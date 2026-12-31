-- CastIron project/workspace sidebar panel: brand mark, compact project rows,
-- add-menu (agent / terminal / browser), topbar tool shortcuts, reload and
-- remove-from-workspaces. Events are handled here and forwarded to window.luau.

local LOGO = [[<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" fill="none"><rect x="18" y="18" width="476" height="476" rx="80" stroke="#f97316" stroke-width="20"/><g transform="translate(104 96) scale(2.5)"><rect x="10" y="8" width="100" height="16" rx="3" fill="currentColor"/><rect x="28" y="24" width="15" height="72" rx="3" fill="currentColor"/><rect x="77" y="24" width="15" height="55" rx="3" fill="currentColor"/><rect x="72" y="64" width="26" height="20" rx="4" fill="#f97316"/><rect x="78" y="69" width="4" height="10" rx="1" fill="currentColor"/><rect x="85" y="69" width="4" height="10" rx="1" fill="currentColor"/></g></svg>]]

local SPAWN_ITEMS = {
	{ id = "agent", label = "Spawn agent" },
	{ id = "terminal", label = "Spawn terminal" },
	{ id = "browser", label = "Spawn browser" },
}

local function render(ui, model)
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

	ui.el("actions", "head", "div")
	ui.classes("actions", "ci-actions")

	ui.el("add", "actions", "button")
	ui.classes("add", "ci-icon-btn")
	ui.attr("add", "title", "Spawn agent, terminal or browser")
	ui.text("add", "+")
	ui.bind("add", "click")

	ui.el("reload", "actions", "button")
	ui.classes("reload", "ci-icon-btn")
	ui.attr("reload", "title", "Reload projects")
	ui.text("reload", "↻")
	ui.bind("reload", "click")

	local items = model.items or {}
	if #items == 0 then
		ui.el("empty", "root", "div")
		ui.classes("empty", "ci-empty")
		ui.text("empty", "No projects yet")
		ui.el("hint", "root", "div")
		ui.classes("hint", "ci-hint")
		ui.text("hint", "Open a folder, then use Add current folder as workspace.")
		return
	end

	ui.el("list", "root", "div")
	ui.classes("list", "ci-list")

	for i, item in ipairs(items) do
		local key = "ws" .. i
		local classes = "ci-row" .. (if item.active then " ci-row-active" else "")
		ui.el(key, "list", "div")
		ui.classes(key, classes)
		ui.attr(key, "role", "button")
		ui.attr(key, "title", item.path)
		ui.bind(key, "click")

		ui.el("a" .. i, key, "span")
		ui.classes("a" .. i, "ci-avatar")
		ui.text("a" .. i, item.initial or "?")

		ui.el("t" .. i, key, "div")
		ui.classes("t" .. i, "ci-row-text")

		ui.el("n" .. i, "t" .. i, "span")
		ui.classes("n" .. i, "ci-name")
		ui.text("n" .. i, item.name)

		ui.el("p" .. i, "t" .. i, "span")
		ui.classes("p" .. i, "ci-path")
		ui.text("p" .. i, item.path)

		if item.tabs and item.tabs > 0 then
			ui.el("c" .. i, key, "span")
			ui.classes("c" .. i, "ci-count")
			ui.text("c" .. i, tostring(item.tabs))
		end

		ui.el("rm" .. i, key, "button")
		ui.classes("rm" .. i, "ci-remove")
		ui.attr("rm" .. i, "title", "Remove from projects")
		ui.text("rm" .. i, "×")
		ui.bind("rm" .. i, "click")
	end

	ui.el("hint", "root", "div")
	ui.classes("hint", "ci-hint")
	ui.text("hint", "+ spawns an agent, terminal or browser · click a project to switch")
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
			ui.menu("add", SPAWN_ITEMS, { x = ev.clientX, y = ev.clientY, select = "agent" })
			return
		end
		if name == "menu" and key == "add" then
			local choice = tostring(ev.value or "")
			if choice ~= "" then
				ui.send("add", "spawn", choice)
			end
			return
		end
		local target = tostring(ev.target or "")
		if name == "click" and string.match(target, "^rm%d+$") then
			if target == key then
				ui.send(target, "click", "")
			end
			return
		end
		if name == "confirm" then
			return
		end
		ui.send(key, name, tostring(ev.value or ""))
	end,
}
