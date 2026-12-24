// Sharing a trip: plan it with others, or take it along as text, a calendar file, an offline copy or a backup.
import { html, useState, useEffect, Icon, Sheet, toast } from '../ui.js?v=9d40cc79';
import { useStore, findTrip, guideOf, canShare, shareTrip } from '../store.js?v=9d40cc79';
import { asText, asCalendar, asOfflinePage, saveFile, saveBackup, names } from '../export.js?v=9d40cc79';
import { copy } from './money.js?v=9d40cc79';
import { closeSheet, openSheet } from '../nav.js?v=9d40cc79';
import { linkFor } from '../link.js?v=9d40cc79';
import { CLAUDE } from '../host.js?v=9d40cc79';

const Way = ({ icon, title, text, children }) => html`<div class="way"><span class="bub"><${Icon} name=${icon} /></span><div><b>${title}</b><p>${text}</p></div>${children}</div>`;

export function ShareSheet({ trip: id }) {
  const s = useStore();
  const trip = findTrip(id);
  const G = guideOf(trip);
  const [busy, setBusy] = useState('');
  const [link, setLink] = useState('');
  // The link is made when the dialog opens: browsers only let a page copy or share right after a press.
  useEffect(() => { if (!CLAUDE && trip) linkFor(trip, G).then(setLink, () => setLink(null)); }, [trip]);
  if (!trip) return null;
  const mine = s.trips.some((t) => t.id === id);
  const together = async (on) => {
    setBusy('share');
    try { await shareTrip(id, on); toast(on ? 'Shared with everyone who can open this page' : 'Only you can see it now'); } catch { toast('Sharing didn’t work. Try again in a moment.'); }
    setBusy('');
  };
  const page = async () => {
    setBusy('Preparing');
    try { await saveFile(names.page(trip), await asOfflinePage(trip, G, setBusy), 'text/html'); } catch { toast('The offline copy could not be made. Check your connection and try again.'); }
    setBusy('');
  };
  const live = canShare();
  const phone = !!navigator.share && matchMedia('(pointer: coarse)').matches;
  const send = () => (phone ? navigator.share({ title: trip.name, url: link }).catch(() => {}) : copy(link, 'Link copied'));
  return html`<${Sheet} title="Share and take along" onClose=${closeSheet}>
    <div class="ways">
      ${CLAUDE ? html`<${Way} icon="users" title="Plan together" text=${trip.shared ? 'Shared. Everyone who can open this page sees this trip, with its bookings and costs. People who may edit the page can change it.' : live ? 'Put this trip where everyone who can open this page sees it, with its bookings and costs. Invite people to the page with Claude’s own Share button.' : 'Works when this page is open in Claude and you are signed in.'}>
        ${live && mine ? html`<button type="button" class=${`btn small ${trip.shared ? 'soft' : ''}`} disabled=${!!busy} onClick=${() => together(!trip.shared)}>${trip.shared ? 'Stop sharing' : 'Share it'}</button>` : null}<//>`
        : link === null ? null : html`<${Way} icon="link" title="Link to this plan" text="Whoever opens it gets their own copy of the days and stops. Bookings, costs, notes and who is going stay with you.">
          <button type="button" class="btn small" disabled=${!link} onClick=${send}>${phone ? 'Send' : 'Copy'}</button><//>`}
      <${Way} icon="download" title="Offline copy" text="One file with every day, street maps, photos, tips, phrases and booking codes. It opens without internet and prints well.">
        <button type="button" class="btn small soft" disabled=${!!busy} onClick=${page}>${busy && busy !== 'share' ? busy : 'Save'}</button><//>
      <${Way} icon="calendar" title="Calendar" text=${trip.start ? 'Every stop and booking as a calendar file for Google, Apple or Outlook.' : 'Add your dates first, then every stop can go in your calendar.'}>
        ${trip.start ? html`<button type="button" class="btn small soft" onClick=${() => saveFile(names.calendar(trip), asCalendar(trip, G), 'text/calendar')}>Save</button>` : html`<button type="button" class="btn small soft" onClick=${() => openSheet('dates', { trip: id })}>Add dates</button>`}<//>
      <${Way} icon="copy" title="Text for a chat" text="The whole plan as plain text, ready to paste into a message.">
        <button type="button" class="btn small soft" onClick=${() => copy(asText(trip, G), 'Plan copied')}>Copy</button><//>
      <${Way} icon="file" title="Backup" text="A file you or a friend can open again under Settings.">
        <button type="button" class="btn small soft" onClick=${() => saveBackup(trip)}>Save</button><//>
    </div><//>`;
}
