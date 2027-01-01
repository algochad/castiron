--!strict
-- CastIron for the native Tern desktop: project/workspace management.
--
-- Projects live in ~/.config/castiron-desktop/workspaces.json (the registry the
-- previous CastIron Desktop wrote). Each project maps to a Tern session of the
-- same name; switching a project switches or creates that session and opens a
-- CastIron session tab in the project folder.

local tern = require("tern")

local HOME = tern.getenv("HOME") or ""
local XDG_CONFIG = tern.getenv("XDG_CONFIG_HOME") or (HOME .. "/.config")
local FILE = XDG_CONFIG .. "/castiron-desktop/workspaces.json"
local CASTIRON_BIN = HOME .. "/.local/bin/castiron"
local MOUNT = "workspaces"
local TOPBAR = "topbar"
local DEFAULT_COLOR = "#f97316"
local PROJECT_COLORS = {
	{ name = "Orange", value = "#f97316", key = "orange" },
	{ name = "Blue", value = "#3b82f6", key = "blue" },
	{ name = "Green", value = "#22c55e", key = "green" },
	{ name = "Purple", value = "#a855f7", key = "purple" },
	{ name = "Pink", value = "#ec4899", key = "pink" },
	{ name = "Yellow", value = "#eab308", key = "yellow" },
	{ name = "Slate", value = "#64748b", key = "slate" },
}
local topbar_git_open = false

type Workspace = {
	id: string,
	name: string,
	path: string,
	active: boolean,
	tabs: number,
	color: string?,
	colorKey: string,
	pinned: boolean,
	missing: boolean,
	last: number,
	index: number,
}

local function color_key(color: any): string
	if type(color) == "string" then
		for _, entry in ipairs(PROJECT_COLORS) do
			if entry.value == color or entry.key == string.lower(color) then
				return entry.key
			end
		end
	end
	return "orange"
end

local store: any = nil
local items: { Workspace } = {}
local sessions: { [string]: any } = {}
local last_signature = ""

local function trim(path: string): string
	return (string.gsub(path, "/+$", ""))
end

local function basename(path: string): string
	local clean = trim(path)
	local name = string.match(clean, "([^/]+)$")
	if name == nil or name == "" then
		return clean
	end
	return name
end

local function load_store(): any
	local ok, text = pcall(tern.fs.read, FILE, 1024 * 1024)
	if ok and type(text) == "string" then
		local ok2, data = pcall(tern.json.decode, text)
		if ok2 and type(data) == "table" then
			if type(data.workspaces) ~= "table" then
				data.workspaces = tern.json.array()
			end
			return data
		end
	end
	return { workspaces = tern.json.array(), activeWorkspaceId = nil }
end

local function save_store()
	if store == nil then
		return
	end
	local ok, text = pcall(tern.json.encode, store, true)
	if not ok or type(text) ~= "string" then
		tern.log.warn("CastIron: cannot encode workspaces")
		return
	end
	tern.fs.write(FILE, text .. "\n"):next(function(_, err)
		if err then
			tern.log.warn("CastIron: cannot save workspaces: " .. tostring(err))
		end
	end)
end

local function read_sessions(cx: WindowCx?)
	sessions = {}
	topbar_git_open = false
	if cx == nil then
		return
	end
	local ok, list = pcall(function()
		return cx.sessions:list()
	end)
	if ok and type(list) == "table" then
		for _, session in ipairs(list) do
			if type(session) == "table" and type(session.name) == "string" then
				sessions[session.name] = session
			end
		end
	end
	local ok_panes, panes = pcall(function()
		return cx.session:panes()
	end)
	if ok_panes and type(panes) == "table" then
		for _, pane in ipairs(panes) do
			if type(pane) == "table" and pane.kind == "git" then
				topbar_git_open = true
				break
			end
		end
	end
end

local function derive()
	items = {}
	if store == nil then
		return
	end
	local list = store.workspaces
	if type(list) ~= "table" then
		return
	end
	local active_id = store.activeWorkspaceId
	local current_name: string? = nil
	for _, w in ipairs(list) do
		if type(w) == "table" and type(w.name) == "string" then
			local session = sessions[w.name]
			if session ~= nil and session.current == true then
				current_name = w.name
				break
			end
		end
	end
	local normal: { Workspace } = {}
	local pinned: { Workspace } = {}
	for _, w in ipairs(list) do
		if type(w) == "table" and type(w.path) == "string" and type(w.name) == "string" then
			local session = sessions[w.name]
			local active = if current_name ~= nil then w.name == current_name else (w.id ~= nil and w.id == active_id)
			local is_pinned = w.pinned == true
			local item: Workspace = {
				id = tostring(w.id or ""),
				name = w.name,
				path = w.path,
				active = active,
				tabs = if session ~= nil and type(session.tabs) == "number" then session.tabs else 0,
				color = if type(w.color) == "string" then w.color else nil,
				colorKey = color_key(w.color),
				pinned = is_pinned,
				missing = not tern.fs.exists(w.path),
				last = tonumber(w.lastActiveAt) or 0,
				index = 0,
			}
			if is_pinned then
				table.insert(pinned, item)
			else
				table.insert(normal, item)
			end
		end
	end
	for _, item in ipairs(pinned) do
		table.insert(items, item)
	end
	for _, item in ipairs(normal) do
		table.insert(items, item)
	end
	for i, item in ipairs(items) do
		item.index = i
	end
end

local function model()
	local rows = {}
	for _, item in ipairs(items) do
		table.insert(rows, {
			index = item.index,
			name = item.name,
			path = item.path,
			active = item.active,
			tabs = item.tabs,
			color = item.color,
			colorKey = item.colorKey,
			pinned = item.pinned,
			missing = item.missing,
			initial = string.upper(string.sub(item.name, 1, 1)),
		})
	end
	return { items = rows }
end

local function signature(): string
	local parts = {}
	for _, item in ipairs(items) do
		table.insert(parts, item.name .. ":" .. tostring(item.active) .. ":" .. tostring(item.tabs) .. ":" .. tostring(item.pinned) .. ":" .. tostring(item.missing) .. ":" .. tostring(item.colorKey) .. ":" .. tostring(item.index))
	end
	return table.concat(parts, "|") .. "|git:" .. tostring(topbar_git_open)
end

local function update_ui()
	tern.ui.update(MOUNT, model())
	tern.ui.update(TOPBAR, { gitOpen = topbar_git_open })
end

local function refresh(cx: WindowCx?)
	store = load_store()
	read_sessions(cx)
	derive()
	last_signature = signature()
	update_ui()
end

local function refresh_sessions(cx: WindowCx)
	read_sessions(cx)
	derive()
	local next_signature = signature()
	if next_signature ~= last_signature then
		last_signature = next_signature
		update_ui()
	end
end

local function command_for_workspace(): string
	if tern.fs.exists(CASTIRON_BIN) then
		return CASTIRON_BIN
	end
	return "castiron"
end

local function find_workspace(path: string): any?
	local clean = trim(path)
	for _, w in ipairs(store.workspaces) do
		if type(w) == "table" and type(w.path) == "string" and trim(w.path) == clean then
			return w
		end
	end
	return nil
end

local function mark_active(id: string)
	if store == nil or type(store.workspaces) ~= "table" then
		return
	end
	store.activeWorkspaceId = id
	for _, w in ipairs(store.workspaces) do
		if type(w) == "table" and tostring(w.id or "") == id then
			w.lastActiveAt = os.time() * 1000
			break
		end
	end
	save_store()
end

local function switch_workspace(cx: WindowCx, name: string, path: string, id: string, create_tab: boolean?, quiet: boolean?)
	read_sessions(cx)
	local found = sessions[name]
	if found ~= nil then
		local ok, err = pcall(function()
			cx.sessions:switch(found.id)
		end)
		if not ok then
			cx:toast("error", "CastIron: cannot switch to " .. name, tostring(err))
			return
		end
	else
		local ok, err = pcall(function()
			cx.sessions:create({ name = name, cwd = path })
		end)
		if not ok then
			cx:toast("error", "CastIron: cannot create " .. name, tostring(err))
			return
		end
		if create_tab == nil or create_tab == true then
			local tab, problem = cx.layout:tab({
				cwd = path,
				name = name,
				launch = { command = command_for_workspace() },
			})
			if tab == nil then
				cx:toast("error", "CastIron: could not open " .. name, problem or path)
			elseif problem ~= nil then
				cx:toast("warning", "CastIron: " .. name .. " opened with a warning", problem)
			end
		end
	end
	mark_active(id)
	read_sessions(cx)
	derive()
	last_signature = signature()
	update_ui()
	if quiet ~= true then
		cx:toast("success", "Workspace: " .. name, path)
	end
end

local function add_record(path: string, name: string?): any
	if store == nil then
		store = load_store()
	end
	if type(store.workspaces) ~= "table" then
		store.workspaces = tern.json.array()
	end
	local clean = trim(path)
	local display_name = name
	if display_name == nil or display_name == "" then
		display_name = basename(clean)
	end
	local now = os.time() * 1000
	local workspace = {
		id = string.format("ws-%d-%x", now, math.random(0, 0xffffff)),
		name = display_name,
		path = clean,
		createdAt = now,
		lastActiveAt = now,
		color = DEFAULT_COLOR,
		kind = "folder",
	}
	table.insert(store.workspaces, workspace)
	store.activeWorkspaceId = workspace.id
	save_store()
	return workspace
end

local function add_workspace(cx: WindowCx, path: string, name: string?)
	local clean = trim(path)
	if clean == "" then
		cx:toast("error", "CastIron: no folder", "")
		return
	end
	local expanded = clean
	if expanded == "~" or string.sub(expanded, 1, 2) == "~/" then
		expanded = HOME .. string.sub(expanded, 2)
	end
	if not tern.fs.exists(expanded) then
		cx:toast("error", "CastIron: folder not found", expanded)
		return
	end
	local existing = find_workspace(expanded)
	if existing ~= nil then
		switch_workspace(cx, tostring(existing.name), tostring(existing.path), tostring(existing.id or ""), false)
		return
	end
	local w = add_record(expanded, name)
	store = load_store()
	switch_workspace(cx, w.name, w.path, w.id, true)
end

local function add_current(cx: WindowCx)
	local ok, pane = pcall(function()
		return cx.session:pane("@focused")
	end)
	local cwd = if ok and type(pane) == "table" then pane.cwd else nil
	if type(cwd) ~= "string" or cwd == "" then
		cx:toast("error", "CastIron: no focused folder", "Focus a terminal pane first")
		return
	end
	add_workspace(cx, cwd, nil)
end

local function workspace_for_cwd(cwd: string): Workspace?
	local clean = trim(cwd)
	local best: Workspace? = nil
	for _, item in ipairs(items) do
		if clean == item.path or string.sub(clean, 1, #item.path + 1) == item.path .. "/" then
			if best == nil or #item.path > #best.path then
				best = item
			end
		end
	end
	return best
end

local function current_workspace_item(): Workspace?
	for _, item in ipairs(items) do
		local session = sessions[item.name]
		if session ~= nil and session.current == true then
			return item
		end
	end
	return nil
end

local function spawn_kind(cx: WindowCx, kind: string, cwd: string?, project_name: string?)
	if kind == "agent" then
		local tab, problem = cx.layout:tab({
			cwd = cwd,
			name = project_name or "CastIron",
			launch = { command = command_for_workspace() },
		})
		if tab == nil then
			cx:toast("error", "CastIron: could not spawn agent", problem or cwd or "")
		end
	elseif kind == "terminal" then
		local tab, problem = cx.layout:tab({
			cwd = cwd,
			name = project_name or "Terminal",
		})
		if tab == nil then
			cx:toast("error", "CastIron: could not spawn terminal", problem or cwd or "")
		end
	elseif kind == "browser" then
		local ok, err = pcall(function()
			cx:command("new_browser_block")
		end)
		if not ok then
			cx:toast("error", "CastIron: could not spawn browser", tostring(err))
		end
	elseif kind ~= "" then
		cx:toast("error", "CastIron: unknown spawn type", kind)
	end
end

local function spawn(cx: WindowCx, kind: string)
	local item = current_workspace_item()
	local cwd: string? = nil
	local project_name: string? = nil
	if item ~= nil then
		cwd = item.path
		project_name = item.name
	else
		local ok, pane = pcall(function()
			return cx.session:pane("@focused")
		end)
		if ok and type(pane) == "table" and type(pane.cwd) == "string" and pane.cwd ~= "" then
			cwd = pane.cwd
			project_name = basename(pane.cwd)
			local containing = workspace_for_cwd(pane.cwd)
			if containing ~= nil then
				item = containing
				cwd = containing.path
				project_name = containing.name
			end
		end
	end
	if item == nil and cwd == nil then
		cx:toast("error", "CastIron: no project selected", "Focus a terminal pane first")
		return
	end
	if item ~= nil then
		local session = sessions[item.name]
		if session == nil or session.current ~= true then
			switch_workspace(cx, item.name, item.path, item.id, false, true)
		end
	end
	spawn_kind(cx, kind, cwd, project_name)
end

local function close_git_views(cx: WindowCx)
	local closed = 0
	local ok, panes = pcall(function()
		return cx.session:panes()
	end)
	if ok and type(panes) == "table" then
		for _, pane in ipairs(panes) do
			if type(pane) == "table" and pane.kind == "git" then
				local closed_ok = pcall(function()
					cx.layout:close(pane.pane)
				end)
				if closed_ok then
					closed += 1
				end
			end
		end
	end
	read_sessions(cx)
	derive()
	last_signature = signature()
	update_ui()
	if closed > 0 then
		cx:toast("success", "Closed Git view", if closed == 1 then "1 pane" else tostring(closed) .. " panes")
	else
		cx:toast("info", "No Git view open")
	end
end

local function remove_workspace_item(index: number)
	local item = items[index]
	if item == nil or store == nil or type(store.workspaces) ~= "table" then
		return
	end
	local rest = tern.json.array()
	for _, w in ipairs(store.workspaces) do
		if type(w) == "table" and tostring(w.id or "") ~= item.id then
			table.insert(rest, w)
		end
	end
	store.workspaces = rest
	if store.activeWorkspaceId == item.id then
		local first = rest[1]
		store.activeWorkspaceId = if type(first) == "table" then first.id else nil
	end
	save_store()
	derive()
	last_signature = signature()
	update_ui()
end

local function record_by_id(id: string): any?
	if store == nil or type(store.workspaces) ~= "table" then
		return nil
	end
	for _, w in ipairs(store.workspaces) do
		if type(w) == "table" and tostring(w.id or "") == id then
			return w
		end
	end
	return nil
end

local function commit_local()
	derive()
	last_signature = signature()
	update_ui()
end

local function move_project(cx: WindowCx, index: number, delta: number)
	local item = items[index]
	local other = items[index + delta]
	if item == nil or other == nil then
		cx:toast("info", "Project is already at the edge")
		return
	end
	if item.pinned ~= other.pinned then
		cx:toast("info", "Pinned projects stay above unpinned ones")
		return
	end
	if store == nil or type(store.workspaces) ~= "table" then
		return
	end
	local a, b = nil, nil
	for pos, w in ipairs(store.workspaces) do
		if type(w) == "table" then
			local id = tostring(w.id or "")
			if id == item.id then
				a = pos
			elseif id == other.id then
				b = pos
			end
		end
	end
	if a == nil or b == nil then
		return
	end
	store.workspaces[a], store.workspaces[b] = store.workspaces[b], store.workspaces[a]
	save_store()
	commit_local()
end

local function prompt_rename_workspace(cx: WindowCx, item: Workspace)
	cx:prompt({
		value = item.name,
		placeholder = "Project name",
		icon = "folder",
		action = "rename",
		placement = "window",
	}):next(function(new_name, _err, next_cx)
		if not next_cx or type(new_name) ~= "string" or new_name == "" then
			return
		end
		local record = record_by_id(item.id)
		if record == nil then
			return
		end
		local old_name = tostring(record.name or item.name)
		record.name = new_name
		save_store()
		local session = sessions[old_name]
		if session ~= nil then
			pcall(function()
				next_cx.sessions:rename(session.id, new_name)
			end)
		end
		read_sessions(next_cx)
		commit_local()
		next_cx:toast("success", "Project renamed", new_name)
	end)
end

local function pick_color(cx: WindowCx, item: Workspace)
	local choices = {}
	for _, entry in ipairs(PROJECT_COLORS) do
		table.insert(choices, {
			id = entry.key,
			label = entry.name,
			detail = entry.value,
			icon = "folder",
			current = entry.key == item.colorKey,
		})
	end
	cx:pick({
		items = choices,
		placeholder = "Project colour",
		icon = "folder",
		action = "set colour",
		placement = "window",
	}):next(function(chosen, _err, next_cx)
		if not chosen or not next_cx then
			return
		end
		local record = record_by_id(item.id)
		if record == nil then
			return
		end
		for _, entry in ipairs(PROJECT_COLORS) do
			if entry.key == chosen.id then
				record.color = entry.value
				break
			end
		end
		save_store()
		commit_local()
	end)
end

local function prompt_project_path(cx: WindowCx, item: Workspace)
	cx:prompt({
		value = item.path,
		placeholder = "/path/to/project",
		icon = "folder",
		action = "set folder",
		placement = "window",
	}):next(function(path, _err, next_cx)
		if not next_cx or type(path) ~= "string" or path == "" then
			return
		end
		local clean = trim(path)
		if clean == "~" or string.sub(clean, 1, 2) == "~/" then
			clean = HOME .. string.sub(clean, 2)
		end
		if not tern.fs.exists(clean) then
			next_cx:toast("error", "CastIron: folder not found", clean)
			return
		end
		local record = record_by_id(item.id)
		if record == nil then
			return
		end
		record.path = clean
		save_store()
		commit_local()
		next_cx:toast("success", "Project folder updated", clean)
	end)
end

local function project_action(cx: WindowCx, index: number, choice: string)
	read_sessions(cx)
	derive()
	local item = items[index]
	if item == nil then
		return
	end
	if choice == "open" then
		switch_workspace(cx, item.name, item.path, item.id, false)
	elseif choice == "agent" or choice == "terminal" or choice == "browser" or choice == "files" then
		switch_workspace(cx, item.name, item.path, item.id, false, true)
		if choice == "files" then
			local ok, err = pcall(function()
				cx:command("new_files_block")
			end)
			if not ok then
				cx:toast("error", "CastIron: cannot open Files", tostring(err))
			end
		else
			spawn_kind(cx, choice, item.path, item.name)
		end
	elseif choice == "pin" then
		local record = record_by_id(item.id)
		if record ~= nil then
			record.pinned = not (record.pinned == true)
			if record.pinned == false then
				record.pinned = nil
			end
			save_store()
			commit_local()
		end
	elseif choice == "up" then
		move_project(cx, index, -1)
	elseif choice == "down" then
		move_project(cx, index, 1)
	elseif choice == "color" then
		pick_color(cx, item)
	elseif choice == "rename" then
		prompt_rename_workspace(cx, item)
	elseif choice == "path" then
		prompt_project_path(cx, item)
	elseif choice == "copy" then
		cx:copy(item.path)
		cx:toast("success", "Project path copied", item.path)
	end
end

local function remove_command(cx: WindowCx)
	refresh(cx)
	if #items == 0 then
		cx:toast("info", "CastIron: no workspaces")
		return
	end
	local choices = {}
	for _, item in ipairs(items) do
		table.insert(choices, {
			id = tostring(item.index),
			label = item.name,
			detail = item.path,
			icon = "folder",
			current = item.active,
			index = item.index,
		})
	end
	cx:pick({
		items = choices,
		placeholder = "Remove a CastIron workspace",
		icon = "folder",
		action = "remove",
		placement = "window",
	}):next(function(chosen)
		if chosen then
			local index = tonumber(chosen.id)
			local item = if index then items[index] else nil
			if item then
				remove_workspace_item(index)
			end
		end
	end)
end

local function rename_command(cx: WindowCx)
	refresh(cx)
	if #items == 0 then
		cx:toast("info", "CastIron: no workspaces")
		return
	end
	local choices = {}
	for _, item in ipairs(items) do
		table.insert(choices, {
			id = tostring(item.index),
			label = item.name,
			detail = item.path,
			icon = "folder",
			current = item.active,
		})
	end
	cx:pick({
		items = choices,
		placeholder = "Rename a CastIron workspace",
		icon = "folder",
		action = "rename",
		placement = "window",
	}):next(function(chosen)
		if not chosen then
			return
		end
		cx:prompt({
			value = chosen.label,
			placeholder = "Workspace name",
			icon = "folder",
			action = "rename",
			placement = "window",
		}):next(function(new_name, _err, next_cx)
			if not next_cx or type(new_name) ~= "string" or new_name == "" then
				return
			end
			local index = tonumber(chosen.id)
			local item = if index then items[index] else nil
			if item == nil then
				return
			end
			local old_name = item.name
			if store ~= nil and type(store.workspaces) == "table" then
				for _, w in ipairs(store.workspaces) do
					if type(w) == "table" and tostring(w.id or "") == item.id then
						w.name = new_name
						break
					end
				end
				save_store()
			end
			local session = sessions[old_name]
			if session ~= nil then
				pcall(function()
					next_cx.sessions:rename(session.id, new_name)
				end)
			end
			store = load_store()
			read_sessions(next_cx)
			derive()
			last_signature = signature()
			update_ui()
			next_cx:toast("success", "Workspace renamed", new_name)
		end)
	end)
end

local function open_picker(cx: WindowCx)
	refresh(cx)
	if #items == 0 then
		cx:toast("error", "CastIron: no workspaces", FILE)
		return
	end
	local choices = {}
	for _, item in ipairs(items) do
		table.insert(choices, {
			id = tostring(item.index),
			label = item.name,
			detail = item.path,
			icon = "folder",
			current = item.active,
			name = item.name,
			path = item.path,
			workspaceId = item.id,
		})
	end
	cx:pick({
		items = choices,
		placeholder = "Open a CastIron workspace",
		icon = "folder",
		action = "open",
		placement = "window",
	}):next(function(chosen, _err, next_cx)
		if chosen and next_cx then
			switch_workspace(next_cx, chosen.name, chosen.path, chosen.workspaceId, false)
		end
	end)
end

local function add_path_command(cx: WindowCx)
	cx:prompt({
		placeholder = "/path/to/project",
		icon = "folder",
		action = "add",
		placement = "window",
	}):next(function(path, _err, next_cx)
		if next_cx and type(path) == "string" and path ~= "" then
			add_workspace(next_cx, path, nil)
		end
	end)
end

local function toggle_git_view(cx: WindowCx)
	read_sessions(cx)
	if topbar_git_open then
		close_git_views(cx)
		return
	end
	local ok, err = pcall(function()
		cx:command("new_git_block")
	end)
	if not ok then
		cx:toast("error", "CastIron: cannot open Git view", tostring(err))
		return
	end
	read_sessions(cx)
	derive()
	last_signature = signature()
	update_ui()
end

local function with_cx(fn: (WindowCx) -> ())
	tern.process.run({ "/bin/true" }, function(_, cx)
		if cx then
			fn(cx)
		end
	end)
end

store = load_store()
derive()

local function handle_ui_event(ev: any)
	local key = tostring(ev.key or "")
	if ev.ev == "click" and key == "tb-git" then
		with_cx(toggle_git_view)
		return
	end
	if ev.ev == "click" and key == "tb-review" then
		with_cx(function(cx)
			local ok, err = pcall(function()
				cx:command("review_changes")
			end)
			if not ok then
				cx:toast("error", "CastIron: cannot review changes", tostring(err))
			end
		end)
		return
	end
	if ev.ev == "project" and key == "add" then
		local choice = tostring(ev.value or "")
		with_cx(function(cx)
			if choice == "current" then
				add_current(cx)
			elseif choice == "path" then
				add_path_command(cx)
			end
		end)
		return
	end
	if ev.ev == "project" and key == "proj" then
		local field_index, choice = string.match(tostring(ev.value or ""), "^(%d+):(.+)$")
		if field_index ~= nil and choice ~= nil then
			local index = tonumber(field_index)
			if index ~= nil then
				with_cx(function(cx)
					project_action(cx, index, choice)
				end)
			end
		end
		return
	end
	if ev.ev ~= "click" then
		return
	end
	if key == "reload" then
		with_cx(function(cx)
			refresh(cx)
		end)
		return
	end
	local remove_index = tonumber(string.match(key, "^rm(%d+)$"))
	if remove_index then
		remove_workspace_item(remove_index)
		return
	end
	local ws_index = tonumber(string.match(key, "^ws(%d+)$"))
	if ws_index then
		if string.match(tostring(ev.target or ""), "^rm%d+$") or string.match(tostring(ev.target or ""), "^mo%d+$") then
			return
		end
		local item = items[ws_index]
		if item then
			with_cx(function(cx)
				switch_workspace(cx, item.name, item.path, item.id, false)
			end)
		end
	end
end

tern.ui.mount(MOUNT, {
	ui = "sidebar",
	slot = "sidebar.panel",
	model = model(),
	event = handle_ui_event,
})

tern.ui.mount(TOPBAR, {
	ui = "topbar",
	slot = "overlay.panel",
	model = { gitOpen = topbar_git_open },
	event = handle_ui_event,
})

tern.command({
	id = "open-workspace",
	title = "Open workspace",
	icon = "folder",
	run = open_picker,
})

tern.command({
	id = "add-current",
	title = "Add current folder as workspace",
	icon = "folder",
	run = add_current,
})

tern.command({
	id = "add-path",
	title = "Add workspace from path…",
	icon = "folder",
	run = add_path_command,
})

tern.command({
	id = "remove-workspace",
	title = "Remove workspace",
	icon = "folder",
	run = remove_command,
})

tern.command({
	id = "rename-workspace",
	title = "Rename workspace",
	icon = "folder",
	run = rename_command,
})

tern.command({
	id = "close-git",
	title = "Close Git view",
	icon = "git",
	run = close_git_views,
})

tern.command({
	id = "reload",
	title = "Reload workspaces",
	icon = "refresh",
	run = function(cx: WindowCx)
		refresh(cx)
		cx:toast("info", "CastIron workspaces reloaded", FILE)
	end,
})

local SPAWN_CHOICES = {
	{ id = "agent", label = "Spawn agent", detail = "Open a CastIron agent session" },
	{ id = "terminal", label = "Spawn terminal", detail = "Open a terminal in this project" },
	{ id = "browser", label = "Spawn browser", detail = "Open a browser block" },
}

local function spawn_picker(cx: WindowCx): boolean
	local ok, err = pcall(function()
		cx:pick({
			placeholder = "Spawn agent, terminal or browser",
			items = SPAWN_CHOICES,
			action = "spawn",
		}):next(function(item, _err, next_cx)
			if item == nil or next_cx == nil then
				return
			end
			spawn(next_cx, tostring(item.id or ""))
		end)
	end)
	if not ok then
		cx:toast("error", "CastIron: could not open spawn picker", tostring(err))
		return false
	end
	return true
end

tern.override("new_tab", function(cx: WindowCx)
	return spawn_picker(cx)
end)

tern.on("window_start", function(cx: WindowCx)
	refresh(cx)
end)

tern.on("pane_created", function(_, cx: WindowCx)
	refresh_sessions(cx)
end)

tern.on("pane_closed", function(_, cx: WindowCx)
	refresh_sessions(cx)
end)

tern.on("focus", function(_, cx: WindowCx)
	refresh_sessions(cx)
end)

tern.on("session_ended", function(_, cx: WindowCx)
	refresh_sessions(cx)
end)
