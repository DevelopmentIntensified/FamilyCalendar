package com.familyplanz.app.phonecal

import com.familyplanz.app.data.ApiResult
import com.familyplanz.app.data.EventDto
import com.familyplanz.app.data.ImportCommitRequest
import com.familyplanz.app.data.ImportFileDto
import com.familyplanz.app.data.ImportPreviewDto
import com.familyplanz.app.data.ImportPreviewRequest
import com.familyplanz.app.data.ImportSource
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.util.Base64

/**
 * Import (phone → FamilyPlanz) and export (FamilyPlanz → phone).
 *
 * Import reuses the web's .ics import flow: the chosen phone instances are
 * written as one .ics per batch, previewed, and the non-duplicate rows
 * committed. Export reads `GET /api/events` in 62-day chunks and upserts
 * into one phone calendar, remembering which phone row holds which event.
 */
class PhoneCalendarSync(
	private val phone: DeviceCalendarGateway,
	private val store: SyncMapStore,
	private val importer: ImportSource,
	private val events: FamilyPlanzEvents,
	private val zone: ZoneId = ZoneId.systemDefault(),
	private val now: () -> Instant = Instant::now,
) {
	/** Phone instances in [from]..[to] (whole days, user's zone) from [calendarIds] into FamilyPlanz calendar [fpCalendarId]. */
	suspend fun importFrom(calendarIds: Set<Long>, from: LocalDate, to: LocalDate, fpCalendarId: String): SyncReport {
		val startMs = from.atStartOfDay(zone).toInstant().toEpochMilli()
		val endMs = to.plusDays(1).atStartOfDay(zone).toInstant().toEpochMilli()
		val found = phone.instances(calendarIds, startMs, endMs)
		val plan = ImportPlanner.plan(found, store.imported().keys, store.exportedEventIds())
		var report = SyncReport(skipped = plan.skipped)
		for (batch in ImportPlanner.batches(plan.toSend)) {
			report = report.plus(importBatch(batch, fpCalendarId))
		}
		return report
	}

	private suspend fun importBatch(batch: List<DeviceEvent>, fpCalendarId: String): SyncReport {
		val ics = IcsWriter.write(batch, now())
		val file = ImportFileDto(IMPORT_FILE_NAME, Base64.getEncoder().encodeToString(ics.toByteArray(Charsets.UTF_8)))
		return when (val preview = importer.preview(ImportPreviewRequest(fpCalendarId, listOf(file)))) {
			is ApiResult.Err -> SyncReport(errors = listOf(preview.error.message))
			is ApiResult.Ok -> commitPicked(batch, fpCalendarId, preview.value)
		}
	}

	/** Commits the rows the preview did not flag as already in FamilyPlanz; the rest count as skipped. */
	private suspend fun commitPicked(batch: List<DeviceEvent>, fpCalendarId: String, preview: ImportPreviewDto): SyncReport {
		val wanted = preview.defaultSelection.toSet()
		val picked = preview.items.filter { keyOf(it) in wanted }
		if (picked.isEmpty()) return SyncReport(skipped = batch.size)
		return when (val r = importer.commit(ImportCommitRequest(fpCalendarId, picked))) {
			is ApiResult.Err -> SyncReport(errors = listOf(r.error.message))
			is ApiResult.Ok -> {
				val commit = r.value
				store.recordImported(ImportPlanner.matchCommitted(batch, commit.importedEvents))
				SyncReport(
					written = commit.imported,
					skipped = batch.size - commit.imported - commit.failed.size,
					errors = commit.failed.map { "Couldn't add \u201c$it\u201d to FamilyPlanz." },
				)
			}
		}
	}

	/** FamilyPlanz events in [from]..[to] into phone calendar [targetCalendarId] (null = the app's own local calendar). */
	suspend fun exportTo(targetCalendarId: Long?, from: LocalDate, to: LocalDate): SyncReport {
		val fetched = mutableListOf<EventDto>()
		for (range in RangeChunks.chunk(from, to)) {
			when (val r = events.range(range.from.toString(), range.to.toString())) {
				is ApiResult.Ok -> fetched += r.value
				is ApiResult.Err -> return SyncReport(errors = listOf(r.error.message))
			}
		}
		val calendarId = targetCalendarId ?: phone.ensureLocalCalendar()
		val existing = phone.existingRows(calendarId, store.exported(calendarId))
		val plan = ExportPlanner.plan(fetched, existing, zone)
		return apply(calendarId, plan)
	}

	private fun apply(calendarId: Long, plan: ExportPlan): SyncReport {
		var written = 0
		var updated = 0
		val errors = mutableListOf<String>()
		val remembered = mutableMapOf<String, Long>()
		for (op in plan.ops) {
			if (op is ExportOp.Update && phone.update(calendarId, op.deviceEventId, op.row)) {
				updated++
				remembered[op.row.fpId] = op.deviceEventId
				continue
			}
			val id = phone.insert(calendarId, op.row)
			if (id == null) {
				errors += "Couldn't write “${op.row.title}” to the phone calendar."
			} else {
				written++
				remembered[op.row.fpId] = id
			}
		}
		store.recordExported(calendarId, remembered)
		return SyncReport(written = written, updated = updated, skipped = plan.skipped, errors = errors)
	}

	private fun keyOf(item: JsonObject): String? = (item["key"] as? JsonPrimitive)?.content

	private fun SyncReport.plus(other: SyncReport) = SyncReport(
		written = written + other.written,
		updated = updated + other.updated,
		skipped = skipped + other.skipped,
		errors = errors + other.errors,
	)

	private companion object {
		const val IMPORT_FILE_NAME = "phone-calendar.ics"
	}
}
