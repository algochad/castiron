-- CastIron topbar icon group, mounted in Tern's overlay.panel and placed in
-- the top-right tool row beside Tern's own topbar buttons.

local function svg(body: string): string
	return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">'
		.. body
		.. "</svg>"
end

local ICON_GIT = svg(
	'<circle cx="4.2" cy="3.5" r="1.6"/><circle cx="4.2" cy="12.5" r="1.6"/><circle cx="11.8" cy="5.6" r="1.6"/><path d="M4.2 5.1v5.8"/><path d="M11.8 7.2c0 2.6-2.2 3.7-4.8 3.7H4.2"/>'
)

local ICON_REVIEW = svg(
	'<rect x="2.5" y="2.5" width="11" height="11" rx="2"/><path d="M8 2.5v11"/><path d="M4.8 6.7h1.5M4.8 9.3h1.5M9.7 8h1.5"/>'
)

local function render(ui, model)
	ui.el("root", "", "div")
	ui.classes("root", "ci-topbar")

	local git_open = model ~= nil and model.gitOpen == true

	ui.el("tb-git", "root", "button")
	ui.classes("tb-git", if git_open then "ci-tb-btn on" else "ci-tb-btn")
	ui.attr("tb-git", "title", if git_open then "Close Git view" else "Git view")
	ui.attr("tb-git", "aria-label", if git_open then "Close Git view" else "Git view")
	ui.svg("tb-git", ICON_GIT)
	ui.bind("tb-git", "click")

	ui.el("tb-review", "root", "button")
	ui.classes("tb-review", "ci-tb-btn")
	ui.attr("tb-review", "title", "Review changes")
	ui.attr("tb-review", "aria-label", "Review changes")
	ui.svg("tb-review", ICON_REVIEW)
	ui.bind("tb-review", "click")
end

return {
	mount = function(ui, model)
		render(ui, model)
	end,
	update = function(ui, model)
		ui.remove("root")
		render(ui, model)
	end,
}
