# Herdr T3 extras

English · [中文](extras.zh-CN.md)

Not part of the layout and not copied by an install; add them by hand if you want them.

## pulls.review

`extras/mods/pulls-review` and `extras/mods/review` add Review to the space panel, using [my pulls.review fork](https://github.com/JinJieBeWater/pulls.review/tree/multi-repo) (`jin.review`). Install both mods; `scripts/update.sh` adds the review render slot. In Herdr T3, + → Review or `cmd-shift-g` opens its unique closable tab. The layout has no Review bar by default; you can add one yourself. An older toggle-only bar collapses to nothing. Switching retains the range, group, file and reading position; closing and re-adding resets to the default range. Pick Changes, Uncommitted, Outgoing, Incoming or Commits in its own toolbar, independently of Files. Its tree keeps reviewed boxes and shares Files' drag-to-terminal and right-click actions without changing the current file or reviewed state. Deleted files only offer Copy path and cannot drag; subgroup rows have neither action. In Herdr's own layout the Review bar's counts still open the chosen diff. See [the guide](guide.md) for reading controls and resource limits.

Review follows your theme, including translucent checkbox colors in themes such as Graphite. The stuck file header keeps an opaque background so scrolling code cannot overlap its filename.

## Theme export for Pi

`extras/mods/t3-theme-export` is the Herdr half of [pi-herdr-theme](https://github.com/JinJieBeWater/pi-stuff/tree/main/packages/pi-herdr-theme), a Pi extension in [my Pi setup](https://github.com/JinJieBeWater/pi-stuff) that makes Pi's colors follow Herdr's. The mod has no UI: whenever the colors Herdr draws with change (a pick in Settings, a layout's theme, the system's light or dark mode, a built-in preset), it writes `{ "name", "colors" }` to `~/.cache/herdr-app-theme.json`; the extension watches that file and regenerates Pi's theme. Install both: copy the folder into `~/.config/herdr-app/mods/`, then ask your Herdr agent to add `{ "id": "theme-export", "type": "block", "size": { "px": 0 }, "content": { "mod": "t3-theme-export" } }` at the end of this layout's `work` column, once. Leave it shown: a hidden block never starts. It only runs in a layout that has it: switch to another and Pi keeps its colors, so add the block there too if you want Pi to follow. `scripts/update.sh` keeps that block when it updates this layout.

## asciicn wallpaper

A Home that is a still picture in [asciicn](https://asciicn.dev)'s style, in your theme's colours, so it changes with the theme, light or dark. It comes with four of asciicn's pictures (Lighthouse, Mountain dusk, Nebula, Ember), and takes your own images. The picture is drawn as sharp as your screen shows it and no sharper, which keeps the memory it takes down: when the window grows, moves to a Retina screen or you zoom in while framing, it is drawn again, the current one staying up meanwhile.

Move the pointer to Home's bottom-right corner and a switcher shows there: `‹ ›` step through the pictures, the crop button frames the picture shown, and `+` adds one. A long name or *Importing…* is cut to fit; `‹ ›` are greyed out only when there's a single picture.

`+` opens a menu: **Choose image…** picks a picture (PNG, JPG, HEIC and the like), and **Open wallpaper folder** shows where your pictures are kept. You can also drop an image straight onto Home.

The framing card then takes the switcher's place. While the picture is read it shows only its name and, if that takes a moment, a progress bar with the step it's on (*Reading image…*, *Drawing Dots…*); if the file can't be read it says why, with **Choose another…** and **Close**. Once the picture shows, the card opens upward; **Cancel** and **Apply** stay where they were. Your current wallpaper stays up until the new picture is ready.

An image previews across Home in **Dots** (halftone). The mode row offers **Dots**, **Braille**, **Blocks** (`░▒▓█`) and **Quadrants** (**Quads** on a narrow card): click one, or use the arrow keys on it. They follow how asciicn draws an image, in your theme's colours. While a mode is drawn for the first time, the one you had stays up, a little faded, and the mode's button carries a loading mark. Going back to a mode you've already seen is instant.

Frame the picture before saving: **Fill** covers the window and may crop, **Fit** shows all of it. The picture is framed against the whole window, so hiding or showing the sidebar doesn't move it: the sidebar only covers its left part. Drag it, scroll with two fingers on a trackpad, or use the arrow keys (Shift moves further). Zoom from 100% to 400% with the mouse wheel or ⌘-scroll (Ctrl-scroll on Linux) at the pointer, or with the slider and its − + buttons, which follow along; `-` and `=` zoom too. **Reset** (or `0`) goes back to 100% with the picture's subject in view. **Apply** (or Enter) saves it and its framing and selects it; **Cancel** (or Esc) goes back to the wallpaper you had, saving nothing. Your original image is never changed or copied, only the drawing made from it.

The framing is kept as a fit, a zoom and an alignment, so it holds in a new Home, after a restart, in another theme and at any window or sidebar size. To change it later, select the picture, built-in ones included, and press the crop button: it opens where you left it, and **Apply** saves the new framing. Its mode can't be changed there; choose the original image again for that.

Home never goes blank between pictures: when you switch, change theme or apply, the picture you had stays up until the next one has loaded, with a small loading mark beside the name in the switcher, or in Home's bottom-right corner. Anything quicker than about a sixth of a second shows no mark at all.

In a light theme, a picture you added from an image is drawn like ink on paper: the marks go where the photo is dark. The built-in ones keep the same tones in both. A phone photo stored on its side is turned upright first.

If Apply can't finish, the card stays open with the reason at its bottom: fix it and press **Apply** again, which reuses the drawing it already saved. Your selected wallpaper doesn't change until Apply succeeds. To delete a picture you added, press the crop button on it, then **Delete** at the card's bottom left, and confirm its name; that also removes its framing.

Your pictures are `.ans` files in `~/.config/herdr-app/asciicn-wallpaper/`, the drawings made from your images. One you copy there from another Herdr appears in the switcher without a preview, covering Home; one you change there is drawn again, keeping its framing. Any other `.ans`, such as one exported from asciicn Studio, isn't shown: a notice says so once. Names may be Unicode, start with `-` or be hidden (`.hidden.ans`); files named only `.ans`, `..ans` or `...ans` are refused, so rename them first.

Install: copy `extras/mods/asciicn-wallpaper` into `~/.config/herdr-app/mods/` and run `scripts/update.sh` once, which adds Wallpaper to this layout's **Home shows**; then pick it in Herdr's Settings › Look. `scripts/update.sh` updates it, and leaves what you added alone. Image selection is available on macOS, and on Linux with `zenity` and ImageMagick installed. Where no file picker is available (including Windows), drop the image on Home; there the menu has only **Open wallpaper folder**. The built-in pictures are asciicn's, MIT (`LICENSE-asciicn`).

## Shepherd (this fork)

`extras/mods/shepherd`, `shepherd-new`, `shepherd-toggle` and `shepherd-head` add a Shepherd to a space: a Claude Code conversation in a **Shepherd** tab that plans work and starts worker agents, hidden Copilot watchers that stop an agent about to break a rule, and a Slingshot that writes the course of action after a stop. Install all four; `scripts/update.sh` then keeps the sidebar row (**＋ Shepherd**, **Guard**, **All**, and **⏸ N** when an agent is stopped) right above the sidebar footer. Keys: `cmd-alt-n` new shepherded space, `cmd-alt-s` this space on or off, `cmd-alt-shift-s` all spaces. Shared rules are in `extras/mods/shepherd/RULES.md`; a project's own go in a `SHEPHERD.md` in its top folder or a repo's root. Each mod's `config.json` is yours and is never shipped or replaced.

**New project space** (**＋ Shepherd**, `cmd-alt-n`): name the space and add one or more folders; the Shepherd's tab comes first. Workers share **Agents** tabs, four to a tab as a grid, and get their own git worktree (under the header folder's `worktrees/`, on a `shepherd/<name>` branch) when another agent already works in that checkout (`"worktrees": "auto" | "always" | "never"` in the Shepherd's `config.json`). **Review** (`cmd-shift-g`) starts on the first repo of the space's folders when the tab isn't in one; `cmd-alt-g` / `cmd-alt-shift-g` step through every repo and worktree in them, with the repo's name at the left of Review's header.

The sidebar block's second row: **⏸ Pause all** (`cmd-alt-p`) stops every working agent's turn in every space and the watchers, and becomes **▶ Resume all**, which tells those agents to carry on; **⏻ Turn off all** ends every agent (click twice). Workers can be any installed agent: `shepherd worker --agent=grok|antigravity|gemini|copilot|qwen|opencode …`, Claude Code by default (`defaultAgent`, and more in `agents`, in `config.json`).

**Review as a git workflow** (this fork): click the repo's name at the left of Review's header (`cmd-alt-r`) for every repo and worktree in the space, with branch and changes; `cmd-alt-g` / `cmd-alt-shift-g` step through them. `Tab` / `shift-Tab` move between the sections (Docs, Code, Config…). The bar along the bottom shows the branch and ↑ahead ↓behind, a commit message (Enter or **Commit**, `cmd-alt-c`, commits every change), **Push ▾** (`cmd-alt-u`: Push, Pull, Fetch, Stash, Apply last stash, Discard; pushing `main`, `master`, `publish` and the like, and discarding, take a second press) and **Agent ▾** (`cmd-alt-m`: the space's Shepherd merges into main after a full check, commits with good messages, reviews, runs the tests, or brings the branch up to date). Every action is also in the command palette under "Review:".

**Seeing web pages:** the Shepherd and its Claude Code workers can use a hidden browser, Playwright MCP, without asking. It's added once to Claude Code for your user (`claude mcp add --scope user playwright -- npx -y @playwright/mcp@0.0.88 --headless --isolated --browser chrome --output-dir ~/.local/state/shepherd/playwright`). Each agent gets its own private browser with no logins. When a task changes a web page, the Shepherd has the worker start the dev server, open the page, check the console, try the change, and screenshot it at desktop and phone width, then looks at the screenshots itself before calling it done. Screenshots are kept in `~/.local/state/shepherd/playwright`. Signing in, submitting forms, posting or paying on a live site is a stop (RULES.md 7b).

**Tutor** (`cmd-alt-t`, or the palette's "Tutor"): each space has a Tutor, a Claude Code conversation briefed to teach one concept at a time and check it landed, as a side panel to the right of the pane you're in. `cmd-alt-t` again puts it away; it keeps its conversation, and in another tab it moves there. It knows your Neovim setup (`~/.config/nvim`), starts connected to Neovim (`--ide`, through claudecode.nvim) so it sees the file you have open, reads the space's files, and changes nothing unless you ask.

**Neovim in Herdr:** Review's **Neovim** button (`cmd-alt-o`) opens the file in front at its first change in the checkout's Neovim, in a tab named `nvim · <repo>`; the next file opens in the same Neovim.

**Usage** (`cmd-shift-u`, the palette's "Usage", or the sidebar's Copilot line): plans left with reset times (Claude's session and weekly limits from `claude /usage`, Copilot's monthly credits, Antigravity's weekly limit), Claude Code requests per hour over the last 24 hours per space, the agents now (click one to go to it), and the Shepherd's Copilot runs against their caps. It reads no logins itself; Refresh reads every plan afresh.

**Staging first:** the bar's second row has **→ staging** and **staging → main**. **→ staging** sends the branch's commits to `staging` (a fast-forward pushes straight there; if `staging` has moved on, the Shepherd merges after a full check); on `staging` itself it pushes it; **staging → main** fast-forwards `main` to exactly what's on `staging` on GitHub, and only that (press twice). Pushing `main` directly is refused, and the Shepherd's rules stop any agent that tries. Which branch is Staging and which is Main is asked once per repo by **Git In Order**, an agent the Shepherd appoints in the Agents tab: in a new space at once, elsewhere from the bar's **Git In Order…** button (shown until the repo is set) or Agent ▾. It suggests names from the repo's branches, you answer once, and it keeps them in the repo's own git config (`herdr.staging`, `herdr.main`). `cmd-alt-o` opens the file in front at its first change in your editor (the one Open in last picked, else VS Code, Cursor or Zed).

## Theme and settings

The layout sets no theme: yours stays. `extras/themes/` holds two light and dark pairs if you want them:

- `catppuccin-mocha` and `catppuccin-latte`: [Catppuccin](https://catppuccin.com)'s official palette, terminal colors as its spec gives them and the panels in Catppuccin's own surfaces (mantle behind, base for cards, surface0 for selection and borders), with blue as the accent.
- `t3-code-dark` and `t3-code-light`: the colors T3 Code's web app draws by default, a true black canvas with accent `#346bf1` and a `#fcfcfc` canvas with accent `#1b4ed8`, with the VS Code terminal palette T3 Code uses. Terminal text takes the chat's 90% foreground, so an agent's replies read like T3 Code's.

Copy the files you want into `~/.config/herdr-app/themes/` and pick one in Settings, or set a pair in `settings.json` so it follows the system's light and dark mode, for example `"theme": { "light": "catppuccin-latte", "dark": "catppuccin-mocha" }`. The preview's other settings:

```json
{
  "font": "Geist Mono",
  "ui_font": "Geist",
  "font_size": 12,
  "zoom": 1.1,
  "minimum_contrast": 3
}
```
