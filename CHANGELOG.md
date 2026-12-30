# Changelog

Notable changes to this application, newest first, per release. This file is written for whoever
deploys the portal or integrates against it.

## v0.6.1

**The words for a file that is too large say what else it may be:** a signed container can also be refused for how
much it holds inside, on the public check page and at a new signing.

**A container without any signature is no longer called signed when a new signing is started from its page**, and
its files can no longer be reordered or removed one by one right after the upload, which the service refused anyway.

**A document that can no longer be signed says so**, and asks to upload it again instead of offering to try again.

**A file name that turns the text around is shown harmlessly**: its direction characters appear as a replacement sign.

**"Try again" after a return from a signing provider works.** When a signing failed after the person came back from
the provider, every new try from that page was refused with "Signing could not be completed". It now signs the same
document, and a PDF that was chosen to be wrapped in a container is still wrapped.

**A file that not everybody signed is marked, and confirmed before signing.** A signed container can hold a file that
not every one of its signatures covers. Such a file is now pointed out: an orange line at the top of the document's page
(in place of "This file already contains a signature"), a mark beside the file and above its preview, on the page and on
the review step of a new signing, and a line in the validation report, also on the public check page. Before anybody
signs such a container, the person who started it and each invited signer alike, the page names the files and asks them
to say they understand that their signature covers them too. The document's trail says who confirmed. The trail's Latvian
heading is now "Darbību audits".

The same is said and asked of a signed container put beside other files, when a file inside it was not signed by
everybody: "It holds an unsigned file". Files gathered here that nobody has signed yet are not marked, whenever they are
added. A confirmation is taken back when the file is taken out of the draft.

Needs the platform's services of the same release, so update the services before this application. With older services
nothing is marked and nothing is asked.

**No file is lost while the set of files of a new signing is being saved.** A file dropped or chosen in that moment was
ignored without a word, and two changes at once could push one another out. Files now wait for their turn and go in in
the order they were given. Until they are in, "Continue to review" and the buttons that take a file out or move it
wait too.

**A co-signer's code keeps the country it names.** A cross-border code (`EE/LV/…`), or a code of a country the list does
not offer (`PNOGB-…`), lost its country when the field was left, and its digits were read again as a code of the country
chosen beside it. With Latvia chosen, an Estonian code became a Latvian one: somebody else's. Now the country beside the
field follows the code, and a country the list does not offer stays in the field with the code.

- A code that is too short, or has letters where only digits belong, is explained by its own country's rule, not by the
  chosen country's.
- A full code whose personal number begins with letters (`PNOIT-…`) can be used: before, leaving the field cut its
  beginning off and the step could not be finished.

After you deploy: an invitation that is already sent does not change. If co-signers were invited with such codes, check
the code shown on the document's page, and cancel a signing that went to the wrong person.

## v0.6.0

**A signing that was closed while you were confirming is said to be closed.** When the sender cancels, one of the signers
declines or the time runs out while a signer is confirming in their signing app or with their card, the signature is not
added, and the page says which of these happened. A signature that had been added already is said to be there. None of
these offers to try again. A cancel or a decline pressed while a signature is being added says so and asks to try again
in a moment. A cancel or a decline that is refused reads the signing and its document again and says that
the signing has changed: one that has ended meanwhile is shown as it is and no longer offers either. When it cannot be
read again the page stays as it was and asks to be reloaded.

Deploy in this order: the database, the envelope service, the signing service, then this app. Nothing else to do.

## v0.5.1

**The eID card option says whether the computer is ready.** On the sign-in and signing pages a line under it reads
"Ready for the card", or says that the browser extension is missing or the eID program is not answering. The page asks
the extension only for its status: no card or certificate is read and no PIN is asked. The sign-in page now loads the
Web eID library (`/web-eid.js`) for this. Nothing is asked on a phone or a tablet. Nothing to do when you deploy.

- Sending a document that is already out for signing says so and leads to the document's page (needs a signing service
  that refuses it with `err:document:inAnotherSigning`).
- Changing the files of a document that is out for signing says so and leads to its page, and a removal or a reorder
  that fails is no longer silent: the list shows what the document holds.
- A document that is not there, or not yours, is said to be not found, without asking to try again.
- The sign-in page says that the session has ended when it ended in the middle of the person's work.
- A file's kind is shown in words, never as its media type.
- A signer's and an organisation's long name wrap in the validation report.

**A card signing that does not get as far as the signature no longer keeps the document held.** Cancelling at the PIN, or
a failure of the card after the signing had begun, left the document held for up to 5 minutes, and the next signer was
told that somebody was signing. The page now ends that signing at once. A signature already sent is left to complete.
Nothing to do when you deploy.

**Signing and documents say what happened.** This needs the portal API of the same change
(signbyte-bff v0.8.0): the reason of a failed signing and the mark on a signing whose files are
deleted come from it.

- A signature level reads as words with its code beside it, everywhere the level is shown.
- A refused archive timestamp no longer says the document is not valid. The page says that the
  document has not changed and, where the signing provider sent a message, shows it as received.
- A failed signing says why: no access to the timestamp service (no "Try again" there), or a
  signature the provider refused, with the provider's message.
- The archive timestamp can be added again and again; after each one the page reads the validation
  again and shows until when the signatures are valid.
- The download before signing is named for what it gives, the original file. A document's page
  offers it where the original is an uploaded file that is still stored, also to an invited
  person before they sign, and not where the document arrived already signed as a PDF or a
  container. While others still have to sign, the signed file is not offered after your
  signature.
- A signing whose files are deleted is a grey row on the start page that is not counted as
  waiting; on your own signing the row leads to History.
- A card program that does not answer is no longer read as a missing extension: the page says
  that it may still be starting and offers to try again.

**The document list fits a phone's screen.** A long file name or file type made the cards of the list wider than the
screen, so the whole home page scrolled sideways. It is now cut short with an ellipsis, as in the desktop table. Nothing to
do when you deploy.

**A document's own page fits a phone's screen.** A long file name made the page wider than the screen, so it scrolled
sideways. The name above the preview and in the validation report now wraps, so it can be read whole, and other long values
on those screens wrap or are cut. Nothing to do when you deploy.

**A card's answer is taken only from the page's own window and origin.** The Web eID library is upstream's 2.2.0 (was
2.1.0). Before, a window that had opened the page, or was opened by it, could answer in the card's place, unless the
application was served with `Cross-Origin-Opener-Policy: same-origin`. Serve it with that header: it keeps such a window
from reaching the page at all.

## v0.5.0

**Before you deploy:** the portal API that refuses another origin's changes by itself goes first, or together with
this release (signbyte-bff v0.7.0). An older one refuses every change this application makes.

**No anti-forgery token is read or sent.** The portal API refuses a change that a page of another origin sent, so the
application no longer copies a token from a cookie into each change. Nothing on the screen changes.

**Built with Node 26 on Vite 8, with every package at a current release at least three days old.** This takes the
build tools off a Vite release with a known critical fault in its development server (CVE-2026-140097), and moves
Vue, Vue I18n and `source-map-js` past the published advisories against the versions used before. Building the
application yourself now needs Node 26 (`.nvmrc`).

**Older browsers are no longer supported:** the application now needs Chrome or Edge 111, Firefox 114, or Safari 16.4
(iOS 16.4), all from the first half of 2023, where it was built for Chrome 87, Edge 88, Firefox 78 and Safari 14.

## v0.4.2

**Adding an archive timestamp with no captured certificate signs the person in again.** When the session holds none
of the person's certificate, the application starts a fresh sign-in with the way the session was signed in by,
through the portal API's `POST /api/portal/v1/login/start`, and adds the archive timestamp once the person is back.
This now works for a session signed in by eID card too, which used to show the original error. The application no
longer calls `POST /api/portal/v1/step-up`, which signbyte-bff v0.4.0 removes; this release works against
signbyte-bff v0.3.2 as well.

## v0.4.1

**The eID card button signs in on the auth service's own page.** Like the other two ways, it starts a sign-in
naming the card (`acr_values=webEid`) and sends the browser to the auth service, which reads the card on its own
sign-in page and sends the browser back signed in. The application no longer reads the card at sign-in, so the
card's sign-in states (waiting for the card, no card software) are the auth service's page's. Card signing is
unchanged: it still reads the card here. **Needs an auth service that reads the card on its page** (authbyte
v0.4.0); against an older one, the card button's sign-in is refused at the auth service.

**The anti-forgery token is read from the portal API's own cookie only.** On an https page the application reads
`__Host-portal_csrf`, which only the API's host can set, and never the plain-named `portal_csrf`: a copy another host
planted under that name, listed first, made every change send a token the API refuses. A page over plain http falls
back to the plain name, as a development API sets it. **Needs a portal API that sets its cookies as `__Host-`**
(signbyte-bff v0.3.2): against an older one served over https, every change is refused.

**The sign-in buttons ask for a method by the auth service's own name.** *eParaksts Mobile* and *eID Scan* send
`eparakstsMobile` and `eidScan` to `POST /api/portal/v1/login/start`, no longer the identity provider's codes; the auth
service translates them for its provider. **Needs an auth service that reads its own method names** (authbyte v0.3.0)
behind a portal API that passes them on (signbyte-bff v0.3.2). Nothing on the screen changes.

## v0.4.0

**A card login can sign through CSC too.** After a Web eID login the signing step shows two cards, *eID card*
and *CSC API*; after an eID Scan login, *eID Scan* and *CSC API*. Each CSC API card carries the description of
the card beside it, because it reads the eID card the same way: in a reader for Web eID, with a phone for eID
Scan. The cards appear only where the deployment runs CSC (the portal is told which signing methods it runs);
elsewhere the step looks as before. The words for the retired single cloud-signature method are gone. The
Web eID *CSC API* card also says what it needs on the computer: *Needs eParakstītājs on this computer. A second PIN
window may appear.* That route reads the card through LVRTC's own browser extension, beside Web eID.

**The identity-code fields show a pattern, not a code.** The example in an empty co-signer field reads
`XXXXXX-XXXXX` for a Latvian personal code and `XXXXXXXXXXX` for the other Baltic formats, instead of a
digit-shaped code. A real-looking example cannot be told from a real person's, and a person copying it
would be inviting someone. Nothing about what the field accepts changed.

## v0.3.0

**The way back belongs to one signer.** *Return to <requester>* is shown only to a signer the requester
gave a return address of their own; a signer without one — an external party the requester invited to
co-sign, say — sees no return and is never sent to, or shown, the requester's system. Until now the
button fell back to a default address stored with the envelope, so an outside co-signer could be handed
the requester's location by omission. The requester decides per signer; the portal infers nothing from
the envelope. Behaviour for a signer with their own address is unchanged: the same button, the same
`signingRequest` · `slot` · `outcome` parameters.

**A co-signer is invited by a personal code and the country that issued it.** The identity-code field on
*Recipients & order* now has a country beside it — Latvia by default, the Baltic states first, then the rest
of the EU and EEA and the two countries recognised by agreement (Moldova, Ukraine). Type the code however it
is written — `XXXXXX-XXXXX`, `XXXXXXXXXXX`, or the qualified `PNOLV-XXXXXX-XXXXX` a card or another system
produces — and on leaving the field it settles to one form; a code that names its own country moves the
dropdown to that country. Nobody types `PNO` any more, and the placeholder no longer suggests it.

The field also explains a code it cannot use, which the portal could not do before: a Latvian personal code
is eleven digits, so ten of them says so and names the count. And an **organisation's** code is refused
outright — `NTR…` is a trade-register number, and an organisation signs with its own e-seal rather than
being invited to a signing, so the field asks for the person's own code instead. Countries outside the
published trust lists are not offered at all: a signature made under one could not be validated here.

**Why this matters for an integrator:** the portal now sends `country` beside `identityRef` when it creates
an envelope or adds a slot, and the platform stores **one** spelling of an identity code, so the same person
invited by a bare code and arriving with a card that spells it `PNOLV-…` is one person rather than two. A
stored code is also displayed the way its own country writes it — a Latvian personal number as
`XXXXXX-XXXXX`, and any other as the full code including its country and type, because a person, a foreign
namesake with the same digits and an organisation's register number must never render alike.

**"Back to document" works after a signing that authorised on the provider's page.** A co-signer who signed
with eParaksts Mobile, eID Scan or a remote credential pressed *Back to document* on the completion screen
and nothing happened — no navigation, no message. The platform returns the browser from those flows to an
address carrying only the signing job, so the document the screen had been opened with was no longer in the
URL, and the button was trying to reach a page it could not name. The destination is now resolved from the
envelope that was signed, and a cancel at the provider's page returns to the same place instead of leaving
the person on the signing screen. A signing with the card was never affected, because that flow never leaves
the page and keeps its address.

## v0.2.0

**A signing a document system prepared now says who asked, and offers the way back.** When an
envelope carries an origin — set by the platform's integration API, never by the portal itself — the
document hub's Details card leads with *Requested by <name>*, and after the person signs, the
completion screen's primary action is *Return to <name>*; the report and download step down to the
outlined row. The same button appears on the hub once the person's part is over — signed or declined,
or the request cancelled — so a decline has a way back too. The browser goes to the return address
stored with the envelope (this signer's own, else the requester's default), with `signingRequest` (the
id of the signing request — the envelope the portal was showing), `slot` and `outcome` (`signed` ·
`declined` · `cancelled`, the person's own act) appended to whatever the address already carries — the
portal sets these three itself, so a stale value in the stored address never wins; anything not `https` is never offered. An envelope started in the portal shows none of this.

**A signing link may name the language.** `/envelopes/{id}?lang=lv` (or `en`) opens the portal in that
language and remembers the choice like a manual switch; an unknown value is ignored and the link still
opens. Nothing to configure.

## v0.1.0

Initial code.

The signing portal's web interface as first released: sign in with a national electronic
identity, upload documents, build signing envelopes, sign with the supported eID methods, and
validate and download the results — a Vue single-page application served as a static bundle in
front of the portal's Backend-for-Frontend. AGPL-3.0-only.
