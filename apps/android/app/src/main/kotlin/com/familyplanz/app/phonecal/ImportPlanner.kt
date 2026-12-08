package com.familyplanz.app.phonecal

import com.familyplanz.app.data.ImportedEventDto

/**
 * What an import sends. [alreadyImported]: in the mapping from an earlier
 * import. [fromFamilyPlanz]: rows this app exported to the phone (sending
 * them back would duplicate). [duplicates]: the same title + start seen
 * twice in this pick (two phone calendars sharing an event).
 */
data class ImportPlan(
	val toSend: List<DeviceEvent>,
	val alreadyImported: Int = 0,
	val fromFamilyPlanz: Int = 0,
	val duplicates: Int = 0,
) {
	val skipped: Int get() = alreadyImported + fromFamilyPlanz + duplicates
}

/**
 * Import dedupe, phone side. The server's import flow dedupes again by
 * title + start against the target calendar, so a lost mapping still
 * cannot duplicate.
 */
object ImportPlanner {
	/** Under the server's 500-row preview/commit cap (`MAX_IMPORT_EVENTS`). */
	const val BATCH_SIZE = 400

	fun plan(events: List<DeviceEvent>, imported: Set<String>, exportedEventIds: Set<Long>): ImportPlan {
		var already = 0
		var ours = 0
		var dupes = 0
		val seen = mutableSetOf<String>()
		val send = mutableListOf<DeviceEvent>()
		for (event in events) {
			when {
				event.eventId in exportedEventIds -> ours++
				event.key in imported -> already++
				!seen.add(matchKey(event.title, event.startMillis)) -> dupes++
				else -> send += event
			}
		}
		return ImportPlan(send, already, ours, dupes)
	}

	fun batches(events: List<DeviceEvent>): List<List<DeviceEvent>> = events.chunked(BATCH_SIZE)

	/**
	 * Device key → FamilyPlanz id for what a commit wrote. The commit echoes
	 * `{id, title, startIso}` per written row; title + start is the server's
	 * own dedupe key, so it pairs each row with the phone event it came from.
	 */
	fun matchCommitted(sent: List<DeviceEvent>, committed: List<ImportedEventDto>): Map<String, String> {
		val byMatch = sent.associateBy { matchKey(it.title, it.startMillis) }
		return committed.mapNotNull { row ->
			val start = TimeParse.instant(row.startIso)?.toEpochMilli() ?: return@mapNotNull null
			val device = byMatch[matchKey(row.title, start)] ?: return@mapNotNull null
			device.key to row.id
		}.toMap()
	}
}
