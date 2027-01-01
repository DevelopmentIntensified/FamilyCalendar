package com.familyplanz.app.birthdays

import com.familyplanz.app.data.ApiResult
import com.familyplanz.app.data.EventDto
import com.familyplanz.app.data.ImportCommitRequest
import com.familyplanz.app.data.ImportFileDto
import com.familyplanz.app.data.ImportPreviewRequest
import com.familyplanz.app.data.ImportSource
import com.familyplanz.app.phonecal.FamilyPlanzEvents
import com.familyplanz.app.phonecal.RangeChunks
import kotlinx.serialization.json.JsonPrimitive
import java.time.Instant
import java.time.LocalDate
import java.util.Base64

/** What one birthday import or export did, for the result line. */
data class BirthdayReport(
	val written: Int = 0,
	val skipped: Int = 0,
	/** Names whose contact and FamilyPlanz days differ, or that matched more than one contact. */
	val conflicts: List<String> = emptyList(),
	/** FamilyPlanz birthdays with no contact of that name. */
	val unmatched: List<String> = emptyList(),
	val errors: List<String> = emptyList(),
)

/**
 * Contact birthdays ↔ FamilyPlanz.
 *
 * Import: each contact birthday becomes a yearly all-day "<Name>'s birthday"
 * series through the web's .ics import (preview, then commit the rows the
 * server does not already hold). Export: each FamilyPlanz birthday is added
 * to the contact of that name when the contact has none; an existing contact
 * birthday is never replaced.
 */
class BirthdaySync(
	private val contacts: ContactsGateway,
	private val store: BirthdaySyncStore,
	private val importer: ImportSource,
	private val events: FamilyPlanzEvents,
	private val today: () -> LocalDate = LocalDate::now,
	private val now: () -> Instant = Instant::now,
) {
	suspend fun importInto(fpCalendarId: String): BirthdayReport {
		val fp = when (val r = familyPlanzBirthdays()) {
			is ApiResult.Ok -> r.value
			is ApiResult.Err -> return BirthdayReport(errors = listOf(r.error.message))
		}
		val plan = BirthdayPlanner.planImport(contacts.contacts(), store.imported().keys, fp)
		var report = BirthdayReport(skipped = plan.skipped)
		for (batch in plan.toSend.chunked(BirthdayPlanner.BATCH_SIZE)) {
			val r = importBatch(batch, fpCalendarId)
			report = report.copy(
				written = report.written + r.written,
				skipped = report.skipped + r.skipped,
				errors = report.errors + r.errors,
			)
		}
		return report
	}

	@Suppress("ReturnCount")
	private suspend fun importBatch(batch: List<PhoneContact>, fpCalendarId: String): BirthdayReport {
		val ics = BirthdayIcs.write(batch, now())
		val file = ImportFileDto(FILE_NAME, Base64.getEncoder().encodeToString(ics.toByteArray(Charsets.UTF_8)))
		val preview = when (val p = importer.preview(ImportPreviewRequest(fpCalendarId, listOf(file)))) {
			is ApiResult.Err -> return BirthdayReport(errors = listOf(p.error.message))
			is ApiResult.Ok -> p.value
		}
		val wanted = preview.defaultSelection.toSet()
		val picked = preview.items.filter { (it["key"] as? JsonPrimitive)?.content in wanted }
		if (picked.isEmpty()) return BirthdayReport(skipped = batch.size)
		return when (val c = importer.commit(ImportCommitRequest(fpCalendarId, picked))) {
			is ApiResult.Err -> BirthdayReport(errors = listOf(c.error.message))
			is ApiResult.Ok -> {
				val byTitle = batch.associateBy { BirthdayTitles.titleFor(it.name).lowercase() }
				store.recordImported(
					c.value.importedEvents.mapNotNull { row -> byTitle[row.title.lowercase()]?.let { it.lookupKey to row.id } }.toMap(),
				)
				BirthdayReport(
					written = c.value.imported,
					skipped = batch.size - c.value.imported - c.value.failed.size,
					errors = c.value.failed.map { "Couldn't add “$it” to FamilyPlanz." },
				)
			}
		}
	}

	suspend fun exportToContacts(): BirthdayReport {
		val fp = when (val r = familyPlanzBirthdays()) {
			is ApiResult.Ok -> r.value
			is ApiResult.Err -> return BirthdayReport(errors = listOf(r.error.message))
		}
		val people = contacts.contacts()
		val plan = BirthdayPlanner.planExport(fp, people, store.imported().values.toSet())
		var written = 0
		val errors = mutableListOf<String>()
		val remembered = mutableMapOf<String, String>()
		for (w in plan.writes) {
			val raw = w.contact.rawContactId
			if (raw != null && contacts.addBirthday(raw, w.fp.birthday)) {
				written++
				remembered[w.fp.eventId] = w.contact.lookupKey
			} else {
				errors += "Couldn't add ${w.fp.name}'s birthday to your contacts."
			}
		}
		store.recordExported(remembered)
		return BirthdayReport(
			written = written,
			skipped = plan.alreadyThere,
			conflicts = plan.conflicts,
			unmatched = plan.unmatched,
			errors = errors,
		)
	}

	/** Every FamilyPlanz birthday the viewer can see: one year of events, read in the server's 62-day chunks. */
	private suspend fun familyPlanzBirthdays(): ApiResult<List<FpBirthday>> {
		val from = today()
		val fetched = mutableListOf<EventDto>()
		for (range in RangeChunks.chunk(from, from.plusDays(BirthdayPlanner.YEAR_DAYS))) {
			when (val r = events.range(range.from.toString(), range.to.toString())) {
				is ApiResult.Ok -> fetched += r.value
				is ApiResult.Err -> return r
			}
		}
		return ApiResult.Ok(BirthdayPlanner.birthdaysIn(fetched))
	}

	private companion object {
		const val FILE_NAME = "contact-birthdays.ics"
	}
}
