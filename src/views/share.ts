/**
 * The "שיתוף" card on the trip screen:
 *  - not shared   → "start sharing"
 *  - owner/editor → status, invite links for viewing and for editing, sync now
 *  - viewer       → status, "view only" explanation
 *  - everyone     → stop syncing on this phone (the local copy stays)
 */
import { state } from '../app/state';
import { esc, toast } from '../ui/dom';
import { inviteLink, joinFromInvite, leaveSharing, startSharing, syncNow } from '../sync/manager';

const ROLE_LABEL = { owner: 'יוצר הטיול', edit: 'עורך', view: 'צפייה בלבד' } as const;

function ago(ms?: number): string {
  if (!ms) return 'עוד לא';
  const m = Math.round((Date.now() - ms) / 60000);
  return m < 1 ? 'עכשיו' : m < 60 ? `לפני ${m} דק׳` : `לפני ${Math.round(m / 60)} שע׳`;
}

/** One line of sync status (HTML-escaped). Empty when the trip is not shared. */
export function syncStatusText(): string {
  const s = state.share;
  if (!s) return '';
  const st = state.sync;
  return st.busy ? '⏳ מסנכרן…' : st.error ? `⚠️ ${esc(st.error)}` : `✔ מסונכרן ${ago(s.lastSync)}`;
}

export function shareCardHtml(): string {
  const s = state.share;
  if (!s) {
    return `
      <section class="card">
        <h3>שיתוף חי</h3>
        <p class="muted">שתף את הטיול עם חברים: כל שינוי מגיע לכולם. אפשר לתת קישור לצפייה בלבד או קישור לעריכה.
        הנתונים מוצפנים. השרת לא יכול לקרוא אותם.</p>
        <button class="btn btn--primary" id="share-start">התחל לשתף</button>
      </section>`;
  }
  const status = syncStatusText();
  const canInvite = s.role !== 'view';
  return `
    <section class="card">
      <h3>שיתוף חי <span class="pill">${ROLE_LABEL[s.role]}</span></h3>
      <p class="muted" id="share-status">${status}</p>
      ${canInvite ? `
        <div class="invite">
          <button class="btn" data-invite="view">👁️ קישור לצפייה</button>
          <button class="btn" data-invite="edit">✏️ קישור לעריכה</button>
        </div>
        <p class="muted small">מי שמקבל קישור לעריכה יכול לשנות הכל ולשתף הלאה. שלח אותו רק לשותפים לטיול.</p>`
      : '<p class="muted small">אתה רואה את הטיול ומקבל עדכונים, אבל לא יכול לשנות אותו. כדי לערוך, בקש קישור לעריכה.</p>'}
      <div class="row">
        <button class="btn" id="share-sync">סנכרן עכשיו</button>
        <button class="btn btn--ghost" id="share-leave">הפסק לסנכרן בטלפון הזה</button>
      </div>
    </section>`;
}

export function bindShareCard(root: HTMLElement): void {
  root.querySelector('#share-start')?.addEventListener('click', async (e) => {
    const b = e.currentTarget as HTMLButtonElement;
    b.disabled = true;
    b.textContent = 'מעלה…';
    try {
      await startSharing();
      toast('הטיול משותף. עכשיו שלח קישור');
    } catch (err) {
      toast(`השיתוף נכשל: ${(err as Error).message}`);
      b.disabled = false;
      b.textContent = 'התחל לשתף';
    }
  });

  root.querySelectorAll<HTMLElement>('[data-invite]').forEach((b) =>
    b.addEventListener('click', async () => {
      const role = b.dataset.invite as 'view' | 'edit';
      const url = inviteLink(role);
      const title = `${state.trip!.name}: ${role === 'edit' ? 'הזמנה לערוך' : 'הזמנה לצפות'}`;
      if (navigator.share) {
        await navigator.share({ title, text: title, url }).catch(() => {});
      } else {
        await navigator.clipboard.writeText(url);
        toast('הקישור הועתק');
      }
    }));

  root.querySelector('#share-sync')?.addEventListener('click', () => void syncNow());
  root.querySelector('#share-leave')?.addEventListener('click', async () => {
    if (!confirm('להפסיק לסנכרן את הטיול בטלפון הזה? העותק שלך נשאר, אבל לא יקבל עדכונים.')) return;
    await leaveSharing();
    toast('הסנכרון הופסק בטלפון הזה');
  });
}

// ---- joining by pasting a link --------------------------------------------
// On iPhone a home-screen app has its own storage and links open in Safari,
// so the app itself must accept a pasted invite link.

export function joinCardHtml(): string {
  return `
    <section class="card">
      <h3>קיבלת קישור הזמנה?</h3>
      <p class="muted small">באייפון, אפליקציה שעל מסך הבית לא נפתחת מקישור. העתק את הקישור והדבק אותו כאן.</p>
      <input id="invite" dir="ltr" placeholder="https://…#join=…" />
      <div class="row"><button class="btn btn--primary" id="join">הצטרף לטיול</button></div>
    </section>`;
}

export function bindJoinCard(root: HTMLElement): void {
  root.querySelector('#join')?.addEventListener('click', async () => {
    const text = root.querySelector<HTMLInputElement>('#invite')!.value.trim();
    const code = text.match(/join=([\w.-]+)/)?.[1] ?? text;
    try {
      const { name, role } = await joinFromInvite(code);
      toast(role === 'edit' ? `הצטרפת לטיול "${name}" עם הרשאת עריכה` : `הצטרפת לטיול "${name}" לצפייה`);
      location.hash = '#/today';
    } catch (e) {
      toast((e as Error).message);
    }
  });
}
