package com.familyplanz.app.ui.tasks

import com.familyplanz.app.domain.Task
import com.familyplanz.app.domain.TaskPriority
import com.familyplanz.app.domain.tasks.OwnerView
import com.familyplanz.app.domain.tasks.TaskDueFilter
import com.familyplanz.app.domain.tasks.TaskFilterKey
import com.familyplanz.app.domain.tasks.ScopeChip
import com.familyplanz.app.domain.tasks.TaskSortKey
import com.familyplanz.app.domain.tasks.TimeFilter
import java.time.LocalDate

/**
 * Everything the Tasks tab can ask for. Null callbacks hide their control, so
 * a preview or a test can render a read-only list.
 */
data class TaskActions(
	val onRefresh: () -> Unit,
	val onOpenSettings: () -> Unit,
	val onToggleComplete: (Task) -> Unit,
	val onStartFocus: (Task) -> Unit,
	val onStopFocus: (Task?) -> Unit,
	val onStartFocusDesktop: ((Task) -> Unit)? = null,
	val onRespond: ((Task, String) -> Unit)? = null,
	val onCreate: ((NewTaskInput) -> Unit)? = null,
	val onEdit: ((Task) -> Unit)? = null,
	val onDelete: ((Task) -> Unit)? = null,
	val onSkip: ((Task) -> Unit)? = null,
	val onClearCompleted: (() -> Unit)? = null,
	val onView: (OwnerView) -> Unit = {},
	val onScope: (ScopeChip) -> Unit = {},
	val onTime: (TimeFilter) -> Unit = {},
	val onSearch: (String) -> Unit = {},
	val onSort: (TaskSortKey) -> Unit = {},
	val onTag: (String) -> Unit = {},
	val onDismissCreateError: () -> Unit = {},
	val onDismissEdit: () -> Unit = {},
	/** C's people chips (#344): a roster id, or null for anyone. */
	val onMember: (String?) -> Unit = {},
	/** #348: null = all, "" = uncategorized. */
	val onCategoryFilter: (String?) -> Unit = {},
	val onDueFilter: (TaskDueFilter) -> Unit = {},
	val onResetFilters: () -> Unit = {},
	/** #350: a summary chip's ×, back to that axis' default. */
	val onClearFilter: (TaskFilterKey) -> Unit = {},
	/** #345: park / un-park; null hides the menu item. */
	val onSetInactive: ((Task, Boolean) -> Unit)? = null,
	/** #346 select mode and the bulk bar; null hides "Select". */
	val select: TaskSelectActions? = null,
)

/** #346: entering select mode, picking rows and the bulk bar's edits. */
data class TaskSelectActions(
	val onEnter: (Task?) -> Unit,
	val onToggle: (Task) -> Unit,
	val onSelectAll: (List<String>) -> Unit,
	val onExit: () -> Unit,
	val onComplete: () -> Unit,
	val onDelete: () -> Unit,
	val onInactive: (Boolean) -> Unit,
	val onDue: (LocalDate?) -> Unit,
	val onAssign: (String?, String) -> Unit,
	val onPriority: (TaskPriority) -> Unit,
	val onCategory: (String?) -> Unit,
)
