# Calendar meetings

Click a calendar event in the daily or weekly plan to open its details inside LeadHelper. The card includes the description and meeting links, location, organizer, participants and their responses. It uses the workspace timezone and preserves the selected occurrence date for recurring events.

Participants can accept or decline invitations. The response is sent for the connected Bitrix user and verified by reading the actual participation status back. Organizers and users outside the attendee list cannot respond. A changed account requires reopening the event. Demo mode never sends responses.

For recurring meetings, the response applies to the invitation series; the card explains this before the action. After a verified response, the plan and reminder scheduler reload the calendar. Declined meetings disappear from the availability view.

The connector requires the existing `calendar` scope. Participant names use the `user` scope; missing name access does not prevent reading the event. Up to 200 participants are shown, with the full count retained.

Provider methods:

- `calendar.event.getbyid`: load the event.
- `calendar.meeting.status.get`: read the current user's response.
- `calendar.meeting.status.set`: change the response, followed by verification.

The provider's successful write response alone does not prove a status change. See the [Bitrix method documentation](https://apidocs.bitrix24.com/api-reference/calendar/calendar-event/calendar-meeting-status-set.html).
