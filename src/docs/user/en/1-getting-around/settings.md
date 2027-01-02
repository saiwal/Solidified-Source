# Settings

Settings are at `/settings`. The left panel lists the sections; click one to
open it on the right. On a phone the list comes first, and **Back** returns to
it.

Most sections have a **Save** button that floats at the bottom right (on a
phone it's in the page actions). Options marked "takes effect immediately"
apply as soon as you change them, before you save.

![Settings page with section list on left and content on right](settings/display.png)

---

## Profile

Your public profile: what people see when they visit your channel.

![Profile settings section](settings/profile.png)

| Field | What it does |
|-------|-------------|
| **Display name** | Your visible name across the network |
| **Short description** | A one-liner about you, e.g. "developer, photographer" |
| **Hometown** | Where you're from or based |
| **Gender** | Optional, shown on your profile |
| **Birthday** | `YYYY-MM-DD`, or `MM-DD` to leave out the year |
| **Homepage** | A web address shown on your profile |
| **About** | A longer bio. Supports BBCode |
| **Keywords** | Comma-separated interests, used for search and friend suggestions |
| **Hide my connections list from others** | Visitors can't see who you're connected to |
| **Publish my profile in the network directory** | Lets people find you in the directory |

### Multiple profiles

With the **Multiple Profiles** feature on, **Profiles** lists every profile
you have. **New Profile** creates one, and **Edit** and **Delete** manage it.
The one marked **Default** is what everyone sees unless you assign them another.

Under **Visible to** you choose which connections see a profile instead of
your default one. Add them one by one, or pick a contact role or privacy group
and click **Add everyone**. Each connection sees only one profile, so adding
someone here moves them away from the profile they saw before.

---

## Account

Your login and what your account uses.

![Account settings section](settings/account.png)

- **Email address**: where your account's mail and email notifications go.
- **Usage & Limits**: limits the hub admin has set for your account (channels, storage, and so on) and how much of each you've used.
- **Storage by type**: how your cloud storage splits into images, video, audio, documents and other files, with your **Largest files**, which are good candidates to delete if you're running out of space.

---

## Channel

Basic configuration for the channel you're using now.

<!-- channel_role -->
### Channel role

The **Channel role** is a permission preset: a social channel, a forum, a
personal journal and so on. It sets who can see your posts, comment, send you
messages and more.

**Permission limits → Configure…** lets you fine-tune each permission ("who
is allowed to do each of these things"). Choosing a different role resets
these limits to the new role's defaults. Changes apply when you save.

<!-- channel_basics -->
### Basics

- **Channel timezone**: the timezone your dates and events are shown in.
- **Default post location**: a place name added to your posts. **Use browser location** fills it in from your device.
- **Post footer**: a short text added below every new post on your channel, like a signature. BBCode, links and `#tags` work. Comments, direct messages and posts on someone else's channel don't get it. The footer becomes part of the post: you can change or remove it by editing that post, and changing it here leaves older posts as they are.
- **Adult content**: mark this channel as one that regularly publishes adult content.
- **Maximum friend requests per day**: limits incoming connection requests to cut down on spam. 0 means no limit.
- **Act as a group/forum channel**: makes the channel work as a forum. Posts sent to it are shared with all its members.

<!-- content_and_import -->
### Content & import

- **Default photo upload folder** / **Default file upload folder**: where uploads land in your cloud storage. `%Y` becomes the current year and `%m` the current month, so `photos/%Y-%m` sorts uploads by month.
- **Expire other channel content after this many days**: deletes posts from other channels after that many days. 0 or blank uses the hub's limit. If both are set, the lower one wins.
- **Only import posts with this text** / **Do not import posts with this text**: filters for what reaches your stream. Put one rule per line: a word, a `#tag`, a `$category`, a `/pattern/`, or `lang=xx` / `lang!=xx` for a language. Leave both blank to import everything.

---

<!-- navigation -->
## Navigation

What your nav shows you, and what visitors can open on your channel. The two
are separate: changing one doesn't change the other.

![Navigation settings section](settings/navigation.png)

### Your nav

Your favorites come first, then your apps in groups. **Hidden** holds the ones
you took out.

- **Handle**: drag an app to another place or under another heading. Dropping it under **Favorites** makes it a favorite, under **Hidden** takes it out of your nav. Or focus the handle and press the up and down arrow keys.
- **⋯ on an app**: the same moves as a menu, handy on a phone.
- **⋯ on a group**: rename it or move it up or down. A group you added can be deleted; its apps go back to the group they came from.
- **Add group**: makes a group of your own. Your nav leaves out empty groups.
- **Add link**: puts any address in your nav, under a name you choose: a page of this hub, a search you run often, another site. Edit or delete it from its **⋯**. Only you see it.
- **Reset groups and order**: back to the built-in groups, in alphabetical order. Favorites and hidden apps stay as they are.
- **Reset to this hub's nav** is there instead if your admin set up a nav for this hub. It also replaces your favorites and hidden apps. Links you added stay.

A hidden app stays on, and search (Ctrl+K) still finds it. To turn an app off,
use **Integrations**.

You can also right-click an app in the nav itself, or press and hold it in the
app drawer on a phone, for the same choices.

<!-- channel-tabs -->
### Visitors' tabs

What visitors can open on your channel: About, Articles, Photos, Files and so
on, in the order you choose.

- **Switch**: shows or hides that tab for visitors. The channel itself is always there.
- **Handle**: drag a tab to another place, or use the arrow keys.
- **Add link**: a tab that leads to any address, such as your shop or a page on another site. Everyone who may see your profile sees it.
- **Add menu**: a tab that opens one of your webpage menus (made under Webpages → Menus), submenus included. Add as many as you like; each is a tab of its own. Everyone who may see your webpages sees it, and items you keep private show only to the people you chose. If you rename or delete the menu, the tab is marked **Menu not found**: edit it and pick the menu again.

Until you change something here, or hide, show or install an app, visitors see
the apps you have in your nav.

Your permissions still decide who gets in. A visitor only sees the tabs they
may open, and hiding a tab doesn't close its page to people who have the link.

---

## Privacy

Who can see your channel and interact with it.

![Privacy settings section](settings/privacy.png)

<!-- advanced_privacy -->
### Advanced privacy options

| Setting | What it does |
|---------|-------------|
| **Automatic permissions** | Apply your default permissions to new connections automatically, without approving each one |
| **Permit all mentions** | Anyone can @mention you, even without a connection |
| **Moderate unsolicited comments** | Comments from people you aren't connected to wait for your approval |
| **Opt out of search indexing** | Asks search engines and the directory not to index you |
| **Suggest me as a potential contact to new members** | This hub may suggest your channel to new members |
| **Reveal my online status** | Visitors can see whether you're online right now |
| **Enable object capabilities (ocap)** | Experimental capability-based access control. Leave it off unless you know you need it |

<!-- local_only_posts -->
### Local-only posts

**Allow local-only posts** adds an option to the composer's privacy picker:
the post keeps its audience but is never delivered anywhere. The people you
allowed can read it only by visiting your channel. It won't appear in their
streams.

---

## Locations

The hubs where your channel lives. A channel can have copies (clones) on
several hubs, so it keeps working if one of them goes down.

- **Sync now**: pushes your channel's current state to every location.
- **Set as primary location**: makes that hub your main address.
- **Drop this location**: removes your channel from that hub. Click **Confirm drop** to finish, or **Cancel**.

---

## Notifications

What you're told about, and how.

![Notifications settings section](settings/notifications.png)

<!-- auto_post_activity -->
### Auto-post activity

Posts a status update for you when you accept a friend request, join a forum
or community, or make an interesting profile change.

<!-- email_notifications -->
### Email notifications

Sends an email to your account address for each event you tick: connection
requests and confirmations, wall posts, follow-up comments, private messages,
friend suggestions, being tagged, being poked, and likes on your posts.

<!-- visual_notifications -->
### Visual notifications

Chooses what counts toward the in-app notification bell and unseen badges:
stream, channel and private-message activity, events, birthdays, system
messages, new connections, shared files, likes, forum posts, public stream
activity and (for admins) new registrations.

<!-- other_notification_options -->
### Other

- **Show new wall posts and messages under Notices**: lists them in Notices as well as in the stream.
- **Mark entire thread read when clicking a notice**: opening a notice also marks the rest of its thread as read.
- **Show oldest notifications first**: reverses the order of the list.
- **Event advance notice (days)**: how many days ahead you're reminded of upcoming events.
- **Desktop notifications**: shows a system notification for new activity while this tab isn't focused.
- **Push notifications**: notifies you even when Hubzilla isn't open in any tab.

If either notification switch says it's blocked, allow notifications for this
site in your browser's site settings, then try again.

---

## Display

How the interface looks and behaves. These settings belong to you, so they
follow you to any device you log in on.

![Display settings section](settings/display.png)

**Look**

- **Color scheme**: pick a preset. **Copy these colors into Custom** starts a custom scheme from the current one. **Custom theme colors** lets you set the background, text and accent, plus **Dark mode** and **Advanced colors** for finer control. Anything you leave unset is derived from those three, and **reset** puts a color back.
- **Font size** and **Font family**: the fonts are grouped by style. The Accessibility group includes OpenDyslexic.
- **Corner roundness**: how rounded cards, buttons and panels are.
- **Background**: a preset image or pattern, or a **Custom URL**. **Clear** removes it.
- **Widget style**: how sidebar and page widgets are framed (card, section, rail, fold and more). Visitors to your pages see your choice. **Bauhaus** gives each widget a red, blue or yellow title band; **Zine** makes widgets tilted paper cut-outs with sticker labels. They pair with the **Bauhaus** colour scheme and the **Josefin Sans** font, and with the **Special Elite** typewriter font.
- **Surfaces**: how cards, panels and sidebars sit over your background image. *Solid* (the default) hides it, *See-through* lets it show faintly through a tint at no performance cost, and *Frosted glass* blurs it. Blur is heavy on slower devices, so low-end phones get See-through instead.
- **Theme**: the classic Hubzilla server theme. It needs a page reload.

**Reading**

- **Items per page**: how many posts load at a time (1 to 30).
- **Stream refresh interval**: how often (in seconds) the network stream checks for new posts.
- **Scroll style**: **Endless scroll**, or a **Load more** button at the bottom.
- **List view behavior**: in list view, a post opens in a window (**List**) or expands in place (**Inbox**).
- **Comment view** and **Comment order**: how replies are laid out, and whether the oldest or newest load first.
- **Post height**: how tall a post can get before it's folded behind "Show more". 0 means never fold.
- **Show emoticons as images**: shows `:shortcode:` emoji as pictures instead of text.

**Writing**

- **Composer window** and **Post window**: whether the composer and opened posts start as a window, docked, or full screen. You can still change each one while it's open.
- **Mention the author when replying**: starts each reply with `@author` so they're notified.

**Widget layout → Reset layout to default** puts the widgets on every page
back where they started.

---

## Keyboard

Keyboard shortcuts work on every page; press **?** for the list of the ones
that work where you are. The main ones:

- **j** / **k** move through a list, **Enter** opens, **g g** / **G** jump to
  the top / bottom; **[** / **]** switch tabs.
- **c** writes a new post, **n** adds a new item on this page (an event, a
  note…), **s** searches the page, **Ctrl+K** opens the search palette,
  **H** turns on help mode.
- **g** then a letter goes to a page: **g n** Network, **g m** Messenger,
  **g C** Calendar, **g h** HQ… After **g** a box lists the letters.
- **u** then a letter changes the view: **u t** next colour scheme, **u v**
  next stream view, **u s** next sort order, **u e** edit the widget layout,
  **u p** pin this app to your favorites or unpin it.
- On a focused post: **r** reply, **l** like, **d** dislike, **b** repeat,
  **\*** star, **o** more actions, **v** show more. On a focused row:
  **e** edit, **d** delete, **o** more actions.
- While something plays: **p** play/pause, **,** / **.** seek, **<** / **>**
  previous/next, **m** mute, **=** / **-** volume, **x** stop, **F** favourite.
- **Ctrl+Enter** sends what you're writing.

The terminal app uses the same keys. Like Display, these settings follow you
to any device you log in on, and to the terminal app.

- **Single-key shortcuts**: turn this off to stop the one-key shortcuts that
  work everywhere. Ctrl+K, Ctrl+Enter and the keys of the media player,
  calendar and other pages keep working.
- **Change**: press the new key, or two keys one after the other (like
  **g q**). Escape cancels. Keys the browser already uses (/, ', space, the
  arrows, Ctrl and Alt combinations) can't be picked, and neither can a key
  another shortcut in the same place already has.
- **Turn off**: that one shortcut no longer has a key.
- **Reset** puts one key back; **Reset all keys** puts them all back.

The number keys 1–9 (jump to a navigation link) can only be turned off or
reset, not moved to other keys.

---

## Integrations

Apps add features to your channel. This list is where you turn them on
and off.

![Integrations settings section](settings/integrations.png)

- **Search apps…** filters the list. **Installed** and **Available** narrow it to apps that are on or off.
- **Switch**: turns an app on or off for this channel. Turning off a part of this interface, like Inbox, Tools and Games, only hides it here.
- **Gear**: opens an app's own settings, where it has any.
- **No page in this interface**: this app, often an addon your hub admin added, can only be turned on or off here. It may still work in the background. Classic apps known to do nothing here aren't listed, unless you already have them installed.
- A long description is cut short. Click it to read the rest.

Where an app goes in your nav is set in **Navigation**.

---

## Features

Optional channel features from the server, such as multiple profiles,
categories and post expiry, plus editor extras like the diagram and LaTeX
buttons. Switch each one **On** or **Off**. A feature marked **Set by your hub
admin** is fixed for every channel on this hub.

---

<!-- blocked -->
## Blocked channels

Hides a channel's posts, comments and search results from you. This needs the
**Superblock** app.

- Type a channel address (`name@example.com`) and click **Block**. Set **Block for** a number of days or weeks to make the block temporary. Leave it at 0 to block permanently.
- **Unblock** removes a block. Expired blocks are marked "block expired".
- **Block reshares from blocked channels**: also hides reshares of a blocked channel's posts by people you haven't blocked.
- **Block incoming posts and activities**: drops blocked content as it arrives. It isn't stored at all, so it won't come back when the block ends.

---

## Portability

Take a copy of your channel with you, or bring one in. This needs the
**Channel Export** app.

- **Export channel**: your identity and connections as one file. Choose the **Sections to include**, then **Download export**. Use this file to move your channel to another hub.
- **Export content**: posts, comments, messages, articles, cards, notes and drafts, one zip per **Year**.
- **Files & photos**: everything in your cloud storage as one zip. This can be large.
- **Calendars & address books**: your CalDAV calendars (`.ics`) and CardDAV address books (`.vcf`).
- **Import content**: adds the content from an export file (`.json` or a yearly `.zip`) to the channel you're using now. Import the oldest year first.
- **Import channel**: restores or moves a whole channel to this hub from an export file.

---

<!-- danger -->
## Danger Zone

Actions that can't be undone.

![Danger zone section with warning styling](settings/danger.png)

**Remove this channel** deletes the channel you're using now, with all its
posts, files and connections, from this hub and all its locations. To
confirm, type the channel's nickname, enter your account password, then click
**Remove channel permanently**.

> Download an export first (see Portability) if you might want anything back.
