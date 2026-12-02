# InfiniTREE: Product Review

## Product Direction

A family-only connection and memory app, not a public social feed. The illustrated garden is the entry point; relationship evidence, invitations and permission boundaries make it useful. Preserve the shaded 2D trees rather than replacing them with a generic dashboard.

## Implemented In This Refinement

- Fixed profile saving unexpectedly switching the map into Add relatives mode. New relatives return to browsing, so the next person tap changes viewpoint. Added an accessible local relationship-word setup beside the visible English/Telugu controls, including explicit marriage confirmation and Cancel/Save. Equivalent co-parent relationship names are grouped without removing evidence or genuine multiple relationships. Added physical mouse/touch regression coverage rather than relying only on scripted button activation.

- Navigation stability: person selection, resize and section return preserve the garden camera instead of triggering Fit. Active navigation selections are no-ops; manual zoom survives relationship-map viewpoint changes. Wheel/pinch gestures stop at the family zoom floor before a fresh gesture can return to trees, and drag-release clicks/remaining transition touches cannot activate a different person. Added four-width camera and gesture regression tests.

- Recorded marriages now show reciprocal Husband/Wife and immediate in-law labels using saved relationship words, with Telugu-in-Latin equivalents. Added explicit marriage and optional co-parent recording to local relative creation. New Aries/wife/child regression fixtures cover reader, diagram and map viewpoints across family boundaries, English/Telugu, four widths, Undo, and safeguards against guessing marriage, parenthood or terminology. Existing family records are unchanged.

- Device-specific layout safeguards: safe-area insets, touch-sized form text without disabling browser zoom, short-landscape maps/photo previews, viewport-bounded dialogs and sticky Close controls. Added 15-size responsive tests for five sections, rotation, preserved edits, keyboard-sized viewports and simulated safe areas. Physical Android/iOS and Safari validation remains a release requirement.

- Family details use one inline expansion with separate connection, personal-information and relationship-note sections. Each route step names both people with its directional relationship; repeated role headings and source notes are reduced without dropping distinct paths. Sidebar members show actual relationships to the named person, including Telugu words and multiple/uncertain links. Cross-family links are grouped by family instead of repeating the family name for each connection.

- Local profile-photo slots on relative cards and profiles, with preview, explicit Save, Cancel, replace and remove. Photos are resized square JPEGs with original metadata removed, bounded storage and existing Undo/recovery safeguards. They appear consistently in maps and lists and are included in backups, but are excluded from circle sharing.

- Refined people cards: decorative initials, a full-width name action, a separate relationship area and a clearly expandable Details footer. Multiple, adoptive and uncertain relationships remain visible; locations and history stay collapsed. Map cards use consistent rounded corners and clearer name/avatar spacing without changing their layout dimensions or selected-person semantics.

- Short, task-based screen titles replace slogans. Family-panel and history headings use a consistent sans-serif hierarchy; map headings separate Relationships from the person's name. Reader view labels are Relatives, Diagram and People, with duplicate history actions removed from the toolbar. Usage guidance stays under About these relationships rather than competing with names; privacy and uncertainty information remain available.

- Simplified garden controls: two view choices, a visible Add relatives action and one Tools panel for advanced actions. Editing has a clear Done editing exit. Family invitations, adding people and history come first; management options are grouped under Family settings.

- Continuous garden navigation: clicking or zooming into a tree reveals its relationship diagram without moving the map viewport. Zooming out returns to the saved garden/hillside camera. Wheel and pinch share bounded zoom, transition gestures cannot bounce between levels, and reduced-motion settings skip animation. Detailed reading remains an explicit option.

- One heading search with grouped people/family matches, explicit capped-result feedback, a clear action and safe keyboard navigation. Dismissed results cannot be activated by a later Enter key.
- More compact relationship cards and a combined filter/count row. Open evidence and filters survive relationship-language changes; changing the person resets the view. Small-phone family controls use one row without removing Privacy or Undo.

- A relationship-first family view: illustrated trees open an in-place diagram; selecting a family from the explorer or choosing Read relationships shows grouped relatives and named connection routes inline, rather than requiring profile and map dialogs. All role labels remain visible; extra routes expand inside each card. Circle shared trees use the same reader, with editing and membership management kept separate from reading.

- A unified ivory-and-forest visual system, original botanical mark, labelled navigation icons, quieter control groups and readable history cards. Offline assets, visible keyboard focus, reduced motion and high-contrast selected states are retained; data and sharing permissions are unchanged.

- Clear navigation: Garden, Circles, Memories, Occasions and Drafts.
- A section-specific primary action with a readable phone label.
- Consistent typography, restrained colour, spacing, focus indicators and a keyboard skip link.
- A compact workspace notice and a separate guide explaining local records, account-based circles and exported guest invitations.
- Garden totals derived from saved records; detailed layout explanations are expandable rather than always taking space.
- Occasion date tiles, status labels, family-scoped filters, upcoming-first ordering and clear empty states. Saving returns to All so an edited event does not disappear behind an active filter.
- People search stays in the garden; populated occasion lists no longer repeat the introductory card.

## Important Boundaries

Family history has structured, chronological stories with optional period/place/writer/source and explicit memory/source-recorded/needs-checking labels. Local stories remain in browser backups and can be downloaded as readable text. Circle members can contribute with explicit all-member sharing consent; writers can edit their own notes and owners can remove them. Revision checks reject stale changes. History is never inferred as genealogy, automatically imported from the garden, or exposed through connected-tree sharing. No claim of permanent archival preservation is made.

Multiple relationship roles are computed from recorded paths, including marriages and lineage across generations. Evidence retains the involved people, families and typed parent links. Explicit marriage status and editable descriptions are supported; descriptions never serve as genealogical proof. Local notes are not uploaded when creating a circle. Server notes require owner consent, are circle-member-only, and are excluded from non-member tree sharing. The bounded rule engine discloses truncated results; it does not certify exhaustive genealogy, biological lineage or legal marital/inheritance status.

Local records are not account-protected or automatically synced. Creating a circle copies a limited snapshot, not a live shared tree. Adding a relative, drawing a connection or exporting an invitation does not grant membership. Guest copies can be forwarded and cannot be recalled. Drafts are not delivered messages.

Connected trees provide independently revocable, selected-person read access between accounts without circle membership. Each direction requires an email-bound invitation, acceptance and owner identity confirmation. The recipient's other family members inherit no access. Names and links are filtered on the server; owner-written connection descriptions do not prove kinship. Local edits are not synchronised, and previously viewed information cannot be recalled.

The person-centered relationship map now projects permitted server records across trees using approved account identities. It polls while open, recalculates multiple recorded paths and drops revoked records. Whole-tree/future-person access requires a new explicit opt-in invitation; older selected-person permissions remain unchanged. Owners can add shared people, add known connections and remove mistaken links. These controls are not collaborative conflict resolution or production-verified identity; review and hosting milestones below still apply.

Dates are grouped using the current device's calendar day, not the venue's time zone. Relationship explanations use recorded links, not guesses from names or location. Tree proximity represents recorded connections, not geographic or emotional closeness.

## Before Inviting Real Families

This remains a local development preview. Visual polish and passing automated checks do not establish production readiness.

1. **Account lifecycle:** verified sign-in, recovery, account deletion/export, ownership transfer and consent workflows, including records about children and relatives without accounts.
2. **Hosted operations:** HTTPS deployment, a durable database, tested backup/restore, monitoring and an independent security/privacy review. Do not expose the development server directly.
3. **Shared record ownership:** define who can propose relationship changes, how conflicting edits are approved, and how a person corrects or removes details about themselves.
4. **Communication:** choose actual delivery channels, notification preferences, blocking/reporting and external guest RSVP handling. Do not present local drafts or copied invitations as delivered.
5. **Real-device usability:** test older relatives, long names and family terminology, screen readers, large text, touch gestures and low-bandwidth connections. Automated viewport checks are not a substitute for these tests.
6. **Android/iOS:** package only after hosted identity, permissions and data recovery work reliably. Native delivery does not solve backend privacy or synchronisation.

## Next Useful Milestone

A small, consent-based hosted pilot with one family: create a tree, approve a relative, correct one relationship, share a selected-audience update, invite a guest to an occasion, and recover data from backup. Measure whether people understand who can see each record before expanding features.
