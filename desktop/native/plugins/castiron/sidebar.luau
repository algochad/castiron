-- CastIron Projects sidebar: brand mark, project-only add menu, search,
-- colored/pinned project rows with active + missing states, per-project
-- actions menu and confirmed removal.

local LOGO = [[<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" fill="none"><rect x="18" y="18" width="476" height="476" rx="80" stroke="#f97316" stroke-width="20"/><g transform="translate(104 96) scale(2.5)"><rect x="10" y="8" width="100" height="16" rx="3" fill="currentColor"/><rect x="28" y="24" width="15" height="72" rx="3" fill="currentColor"/><rect x="77" y="24" width="15" height="55" rx="3" fill="currentColor"/><rect x="72" y="64" width="26" height="20" rx="4" fill="#f97316"/><rect x="78" y="69" width="4" height="10" rx="1" fill="currentColor"/><rect x="85" y="69" width="4" height="10" rx="1" fill="currentColor"/></g></svg>]]

local ADD_ITEMS = {
	{ id = "current", label = "Add current folder as project" },
	{ id = "path", label = "Add project from path…" },
}

local state = {
	filter = "",
	model = nil,
	menu_index = nil,
	remove_index = nil,
}

local function lower(value: any): string
	return string.lower(tostring(value or ""))
end

local function matches(item: any, filter: string): boolean
	if filter == "" then
		return true
	end
	local needle = string.lower(filter)
	return string.find(lower(item.name), needle, 1, true) ~= nil
		or string.find(lower(item.path), needle, 1, true) ~= nil
end

local function update_total(ui, model, shown: number)
	ui.text("total", if state.filter ~= "" then tostring(shown) .. "/" .. tostring(#(model.items or {})) else tostring(#(model.items or {})))
end

local function render_body(ui, model, filter)
	local items = model.items or {}
	local shown = {}
	for _, item in ipairs(items) do
		if matches(item, filter) then
			table.insert(shown, item)
		end
	end

	ui.el("body", "root", "div")
	ui.classes("body", "ci-body")

	if #items == 0 then
		ui.el("empty", "body", "div")
		ui.classes("empty", "ci-empty")
		ui.text("empty", "No projects yet")
		ui.el("empty-hint", "body", "div")
		ui.classes("empty-hint", "ci-hint")
		ui.text("empty-hint", "Use + to add the focused folder or a folder path.")
		return
	end

	if #shown == 0 then
		ui.el("noresults", "body", "div")
		ui.classes("noresults", "ci-empty")
		ui.text("noresults", "No matching projects")
		return
	end

	ui.el("list", "body", "div")
	ui.classes("list", "ci-list")

	for _, item in ipairs(shown) do
		local i = item.index
		local key = "ws" .. i
		local classes = "ci-row"
		if item.active then
			classes ..= " ci-row-active"
		end
		if item.missing then
			classes ..= " ci-row-missing"
		end
		ui.el(key, "list", "div")
		ui.classes(key, classes)
		ui.attr(key, "role", "button")
		ui.attr(key, "title", item.path)
		ui.bind(key, "click")

		ui.el("a" .. i, key, "span")
		ui.classes("a" .. i, "ci-avatar c-" .. tostring(item.colorKey or "orange"))
		ui.text("a" .. i, item.initial or "?")

		ui.el("t" .. i, key, "div")
		ui.classes("t" .. i, "ci-row-text")

		ui.el("n" .. i, "t" .. i, "span")
		ui.classes("n" .. i, "ci-name")
		ui.text("n" .. i, item.name)

		ui.el("p" .. i, "t" .. i, "span")
		ui.classes("p" .. i, "ci-path")
		ui.text("p" .. i, if item.missing then item.path .. " · missing" else item.path)

		if item.pinned then
			ui.el("pin" .. i, key, "span")
			ui.classes("pin" .. i, "ci-pin")
			ui.attr("pin" .. i, "title", "Pinned")
			ui.text("pin" .. i, "★")
		end

		if item.tabs and item.tabs > 0 then
			ui.el("c" .. i, key, "span")
			ui.classes("c" .. i, "ci-count")
			ui.text("c" .. i, tostring(item.tabs))
		end

		ui.el("mo" .. i, key, "button")
		ui.classes("mo" .. i, "ci-more")
		ui.attr("mo" .. i, "title", "Project actions")
		ui.text("mo" .. i, "⋯")
		ui.bind("mo" .. i, "click")

		ui.el("rm" .. i, key, "button")
		ui.classes("rm" .. i, "ci-remove")
		ui.attr("rm" .. i, "title", "Remove project")
		ui.text("rm" .. i, "×")
		ui.bind("rm" .. i, "click")
	end
end

local function render(ui, model)
	state.model = model
	ui.el("root", "", "div")
	ui.classes("root", "ci-panel")

	ui.el("brand", "root", "div")
	ui.classes("brand", "ci-brand")
	ui.el("logo", "brand", "span")
	ui.classes("logo", "ci-logo")
	ui.svg("logo", LOGO)
	ui.el("brand-name", "brand", "span")
	ui.classes("brand-name", "ci-brand-name")
	ui.text("brand-name", "CastIron")

	ui.el("head", "root", "div")
	ui.classes("head", "ci-head")

	ui.el("title", "head", "span")
	ui.classes("title", "ci-title")
	ui.text("title", "Projects")

	ui.el("total", "head", "span")
	ui.classes("total", "ci-total")
	ui.text("total", tostring(#(model.items or {})))

	ui.el("actions", "head", "div")
	ui.classes("actions", "ci-actions")

	ui.el("add", "actions", "button")
	ui.classes("add", "ci-icon-btn")
	ui.attr("add", "title", "Add project")
	ui.text("add", "+")
	ui.bind("add", "click")

	ui.el("reload", "actions", "button")
	ui.classes("reload", "ci-icon-btn")
	ui.attr("reload", "title", "Reload projects")
	ui.text("reload", "↻")
	ui.bind("reload", "click")

	if #(model.items or {}) > 0 then
		ui.el("search", "root", "div")
		ui.classes("search", "ci-search")
		ui.el("filter", "search", "input")
		ui.classes("filter", "ci-search-input")
		ui.attr("filter", "type", "text")
		ui.attr("filter", "placeholder", "Search projects…")
		ui.attr("filter", "aria-label", "Search projects")
		ui.field("filter", state.filter)
		ui.bind("filter", "input")
		ui.el("filter-clear", "search", "button")
		ui.classes("filter-clear", "ci-search-clear")
		ui.attr("filter-clear", "title", "Clear search")
		ui.text("filter-clear", "×")
		ui.bind("filter-clear", "click")
	end

	render_body(ui, model, state.filter)

	ui.el("hint", "root", "div")
	ui.classes("hint", "ci-hint")
	ui.text("hint", "+ adds a project · ⋯ project actions · click to switch")
end

local function find_item(index: number): any?
	local model = state.model
	if model == nil then
		return nil
	end
	for _, item in ipairs(model.items or {}) do
		if item.index == index then
			return item
		end
	end
	return nil
end

local function row_menu(ui, index: number, x: any, y: any)
	local item = find_item(index)
	if item == nil then
		return
	end
	local rows = {
		{ id = "open", label = "Open project" },
		{ id = "agent", label = "New agent" },
		{ id = "terminal", label = "New terminal" },
		{ id = "browser", label = "New browser" },
		{ id = "files", label = "Open Files block" },
		{ id = "pin", label = if item.pinned then "Unpin project" else "Pin project" },
		{ id = "up", label = "Move up" },
		{ id = "down", label = "Move down" },
		{ id = "color", label = "Colour…" },
		{ id = "rename", label = "Rename…" },
		{ id = "path", label = "Change folder path…" },
		{ id = "copy", label = "Copy path" },
		{ id = "remove", label = "Remove project…" },
	}
	state.menu_index = index
	ui.menu("mo" .. tostring(index), rows, { x = x, y = y })
end

local function ask_remove(ui, index: number)
	local item = find_item(index)
	if item == nil then
		return
	end
	state.remove_index = index
	ui.confirm("rm" .. tostring(index), {
		title = "Remove project?",
		message = "Remove “" .. item.name .. "” from Projects? Files and Tern sessions are kept.",
		confirm = "Remove",
		cancel = "Cancel",
		destructive = true,
	})
end

local function refresh_body(ui)
	local model = state.model
	if model == nil then
		return
	end
	ui.remove("body")
	render_body(ui, model, state.filter)
	local shown = 0
	for _, item in ipairs(model.items or {}) do
		if matches(item, state.filter) then
			shown += 1
		end
	end
	update_total(ui, model, shown)
end

return {
	mount = function(ui, model)
		render(ui, model)
	end,
	update = function(ui, model)
		ui.remove("root")
		render(ui, model)
	end,
	event = function(ui, ev)
		local name = tostring(ev.ev or "")
		local key = tostring(ev.key or "")
		if name == "click" and key == "add" then
			ui.menu("add", ADD_ITEMS, { x = ev.clientX, y = ev.clientY, select = "current" })
			return
		end
		if name == "menu" and key == "add" then
			local choice = tostring(ev.value or "")
			if choice ~= "" then
				ui.send("add", "project", choice)
			end
			return
		end
		if name == "menu" then
			local index = tonumber(string.match(key, "^mo(%d+)$"))
			local choice = tostring(ev.value or "")
			if index ~= nil and choice ~= "" then
				if choice == "remove" then
					ask_remove(ui, index)
				else
					ui.send("proj", "project", tostring(index) .. ":" .. choice)
				end
			end
			return
		end
		if name == "confirm" then
			local index = tonumber(string.match(key, "^rm(%d+)$")) or state.remove_index
			state.remove_index = nil
			if index ~= nil and tostring(ev.value or "") == "confirm" then
				ui.send("rm" .. tostring(index), "click", "")
			end
			return
		end
		if name == "input" and key == "filter" then
			state.filter = tostring(ev.value or "")
			refresh_body(ui)
			return
		end
		if name == "click" and key == "filter-clear" then
			state.filter = ""
			ui.field("filter", "")
			refresh_body(ui)
			return
		end
		local target = tostring(ev.target or "")
		if name == "click" then
			local rm_index = tonumber(string.match(target, "^rm(%d+)$"))
			if rm_index ~= nil then
				if target == key then
					ask_remove(ui, rm_index)
				end
				return
			end
			local mo_index = tonumber(string.match(target, "^mo(%d+)$"))
			if mo_index ~= nil then
				if target == key then
					row_menu(ui, mo_index, ev.clientX, ev.clientY)
				end
				return
			end
		end
		if name == "confirm" or name == "menu" then
			return
		end
		ui.send(key, name, tostring(ev.value or ""))
	end,
}
