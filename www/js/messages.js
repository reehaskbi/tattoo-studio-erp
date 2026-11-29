// WhatsApp messages: booking confirmation, appointment reminder. Opens wa.me; nothing is sent automatically.
import { state, getClient, clientName, artistName, projectTitle, paidOf, depositDue } from './store.js';
import { fmtDate, fmtTime, money, toast } from './ui.js';

export function waPhone(c) {
  let phone = String(c?.mobile || '').replace(/\D/g, '');
  if (phone.length === 10 && state.settings.waCountryCode) phone = String(state.settings.waCountryCode).replace(/\D/g, '') + phone;
  return phone;
}

export function openWhatsApp(c, text) {
  if (!c?.mobile) { toast('This client has no mobile number', 'err'); return; }
  window.open(`https://wa.me/${waPhone(c)}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
}

const when = w => `${fmtDate(w.startDate)}${w.startTime ? ' at ' + fmtTime(w.startTime) : ''}`;

export function confirmationText(w) {
  const c = getClient(w.clientId), s = state.settings;
  const dep = depositDue(w), paid = paidOf(w);
  return [
    `Hi ${c?.firstName || ''}, your ${w.status === 'Consultation' ? 'consultation' : 'tattoo appointment'} at *${s.studioName}* is confirmed.`,
    `📅 ${when(w)}${w.duration ? ` (about ${w.duration} hr)` : ''}`,
    w.artistId ? `🎨 Artist: ${artistName(w.artistId)}` : '',
    w.projectName ? `✒️ ${w.projectName}` : '',
    paid ? `Advance received: ${money(paid)}` : dep ? `Advance deposit to confirm: ${money(dep)}` : '',
    s.studioAddress ? `📍 ${s.studioAddress}` : '',
    '', 'Reply here if you need to reschedule.',
  ].filter(x => x !== '').join('\n');
}

export function reminderText(w) {
  const c = getClient(w.clientId), s = state.settings;
  return [
    `Hi ${c?.firstName || ''}, a reminder of your ${w.status === 'Consultation' ? 'consultation' : 'session'} at *${s.studioName}*:`,
    `📅 ${when(w)}`,
    w.artistId ? `🎨 With ${artistName(w.artistId)}` : '',
    `✒️ ${projectTitle(w)}`,
    '', 'Please eat well, stay hydrated and avoid alcohol 24 hours before. See you soon!',
  ].filter(x => x !== '').join('\n');
}

export const sendConfirmation = w => openWhatsApp(getClient(w.clientId), confirmationText(w));
export const sendReminder = w => openWhatsApp(getClient(w.clientId), reminderText(w));
export const clientLabel = id => clientName(getClient(id));
