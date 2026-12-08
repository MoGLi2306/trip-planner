/**
 * "המכשירים שלי": the same trips on the phone, the computer and any other
 * device of mine. No accounts: the first device makes a device link, every
 * other device opens it (or pastes it) once. From then on every trip, new
 * ones included, syncs between them. See src/sync/library.ts.
 */
import { createLibrary, deviceLink, joinFromInvite, library, linkDevice, unlinkDevice } from '../sync/manager';
import { closeSheet, esc, openSheet, toast } from '../ui/dom';

function ago(ms?: number): string {
  if (!ms) return 'עוד לא';
  const m = Math.round((Date.now() - ms) / 60000);
  return m < 1 ? 'עכשיו' : m < 60 ? `לפני ${m} דק׳` : `לפני ${Math.round(m / 60)} שע׳`;
}

export function devicesCardHtml(): string {
  if (!library.linked) {
    return `
      <section class="card">
        <h3>📱💻 המכשירים שלי</h3>
        <p class="muted">רוצה לעבוד על הטיולים גם במחשב וגם בטלפון? חבר את המכשירים פעם אחת, ומאז כל שינוי וכל טיול חדש מופיעים בכולם.</p>
        <div class="row"><button class="btn btn--primary" data-devices>חבר מכשיר נוסף</button></div>
      </section>`;
  }
  return `
    <section class="card">
      <h3>📱💻 המכשירים שלי <span class="pill pill--ok">מחובר</span></h3>
      <p class="muted small">כל הטיולים שלך מסונכרנים בין המכשירים שלך (${ago(library.lastSync)}).</p>
      <div class="row"><button class="btn" data-devices>הוסף עוד מכשיר</button></div>
    </section>`;
}

export function bindDevicesCard(root: HTMLElement): void {
  root.querySelectorAll('[data-devices]').forEach((b) => b.addEventListener('click', openDevicesSheet));
}

export function openDevicesSheet(): void {
  if (!library.linked) {
    openSheet(`
      <h2>חיבור המכשירים שלי</h2>
      <ol class="steps">
        <li>לחץ "צור קישור". הטיולים שבמכשיר הזה נשמרים בענן, מוצפנים. רק המכשירים שלך יכולים לקרוא אותם.</li>
        <li>שלח את הקישור לעצמך (וואטסאפ לעצמך, מייל) ופתח אותו במכשיר השני. באייפון, באפליקציה שעל מסך הבית, הדבק אותו בתיבה "יש לי קישור".</li>
        <li>זהו. מעכשיו כל מה שתוסיף, בכל מכשיר, יופיע בכולם.</li>
      </ol>
      <div class="row"><button class="btn btn--primary grow" id="create">צור קישור</button></div>
      <p class="muted small">כבר חיברת מכשיר אחר? פתח שם את "המכשירים שלי", העתק את הקישור והדבק אותו כאן:</p>
      ${pasteBoxHtml()}`, (body) => {
      body.querySelector('#create')!.addEventListener('click', async (e) => {
        const b = e.currentTarget as HTMLButtonElement;
        b.disabled = true;
        b.textContent = 'מעלה…';
        try {
          await createLibrary();
          openDevicesSheet();
        } catch (err) {
          toast(`החיבור נכשל: ${(err as Error).message}`);
          b.disabled = false;
          b.textContent = 'צור קישור';
        }
      });
      bindPasteBox(body);
    });
    return;
  }
  const url = deviceLink();
  openSheet(`
    <h2>הוסף מכשיר</h2>
    <p>פתח את הקישור הזה במכשיר השני (או הדבק אותו שם בתיבה "יש לי קישור"):</p>
    <input readonly dir="ltr" value="${esc(url)}" id="link" />
    <div class="row">
      <button class="btn btn--primary grow" id="send">שלח / העתק</button>
    </div>
    <p class="warn small">⚠️ הקישור הזה פותח את <b>כל</b> הטיולים שלך עם הרשאת עריכה. שלח אותו רק לעצמך. כדי לשתף חבר בטיול אחד, השתמש ב"שיתוף חי" במסך הטיול.</p>
    <hr />
    <button class="btn btn--ghost" id="unlink">נתק את המכשיר הזה</button>
    <p class="muted small">הטיולים נשארים כאן, אבל שינויים כבר לא יגיעו למכשירים האחרים ומהם.</p>`, (body) => {
    body.querySelector('#send')!.addEventListener('click', async () => {
      if (navigator.share) await navigator.share({ title: 'מסלול: המכשירים שלי', url }).catch(() => {});
      else {
        await navigator.clipboard.writeText(url);
        toast('הקישור הועתק');
      }
    });
    body.querySelector('#unlink')!.addEventListener('click', async () => {
      if (!confirm('לנתק את המכשיר הזה מהמכשירים האחרים שלך?')) return;
      await unlinkDevice();
      closeSheet();
      toast('המכשיר נותק');
    });
  });
}

// ---- one paste box for every kind of link -----------------------------------
// On iPhone a home-screen app has its own storage and links open in Safari,
// so the app itself must accept a pasted link: a trip invite or a device link.

export function pasteBoxHtml(): string {
  return `
    <div class="paste">
      <input id="paste" dir="ltr" placeholder="הדבק כאן קישור (טיול של חבר או מכשיר שלי)" />
      <button class="btn btn--primary" id="paste-go">פתח</button>
    </div>`;
}

export function bindPasteBox(root: HTMLElement): void {
  root.querySelector('#paste-go')?.addEventListener('click', async (e) => {
    const b = e.currentTarget as HTMLButtonElement;
    const text = root.querySelector<HTMLInputElement>('#paste')!.value.trim();
    if (!text) return;
    b.disabled = true;
    try {
      await openPastedLink(text);
      closeSheet();
      location.hash = '#/home';
    } catch (err) {
      toast((err as Error).message);
    } finally {
      b.disabled = false;
    }
  });
}

/** A pasted or opened link: "#link=…" (my device) or "#join=…" (a trip). */
export async function openPastedLink(text: string): Promise<void> {
  const link = text.match(/link=([\w.-]+)/)?.[1] ?? (text.startsWith('l.') ? text : null);
  if (link) {
    const n = await linkDevice(link);
    toast(`המכשיר חובר: ${n} טיולים`);
    return;
  }
  const code = text.match(/join=([\w.-]+)/)?.[1] ?? text;
  const { name, role } = await joinFromInvite(code);
  toast(role === 'edit' ? `הצטרפת לטיול "${name}" עם הרשאת עריכה` : `הצטרפת לטיול "${name}" לצפייה`);
}

export function openPasteSheet(): void {
  openSheet(`
    <h2>יש לי קישור</h2>
    <p class="muted small">קיבלת קישור לטיול של חבר, או קישור מהמכשיר השני שלך? הדבק אותו כאן.</p>
    ${pasteBoxHtml()}`, (body) => {
    bindPasteBox(body);
    body.querySelector<HTMLInputElement>('#paste')!.focus();
  });
}

