// For each company question on the landing page: three answers people really
// give, the words an interviewer would pick at, and what they would say.
// Written for this page; the app writes its follow-ups from your own answer.

export const PUSHBACK = {
  google: [
    { say: "Give each region a fifth of the quota and never talk.", hit: "a fifth of the quota", back: "A customer sends everything through Frankfurt. They're blocked at 20% of what they pay for. What do you tell them?" },
    { say: "One central Redis. Every check goes there.", hit: "Every check goes there", back: "Sydney to Virginia and back is about 200 milliseconds. You had 5. Now what?" },
    { say: "Count locally and share totals every second.", hit: "every second", back: "So for one second, all five regions can each hand out the full quota. Who decided five times over is fine?" },
  ],
  meta: [
    { say: "Spread each stream's viewers across every connection server.", hit: "every connection server", back: "Then every reaction has to reach every server. What did spreading them save you?" },
    { say: "Add up reactions for a second, then send one total.", hit: "for a second", back: "You've spent the whole one-second budget before sending anything. What's left for delivery?" },
    { say: "Add servers automatically when load climbs.", hit: "when load climbs", back: "Five million people arrived within a minute. Your new servers take three to start. What happens in between?" },
  ],
  amazon: [
    { say: "Write every cart to two regions before saying it's saved.", hit: "before saying it's saved", back: "You've just added a trip between regions to every click, in your busiest minute. Defend it." },
    { say: "Copy carts to the second region in the background.", hit: "in the background", back: "Then the last few seconds of carts died with the region. One was mine. What do I see?" },
    { say: "Keep a copy of the cart in the browser.", hit: "in the browser", back: "I filled it on my phone. I'm paying on my laptop. Where is it?" },
  ],
  microsoft: [
    { say: "The last person to save wins.", hit: "The last person", back: "So you dropped someone's typing, silently. The brief says never. Try again." },
    { say: "Use a CRDT, so the edits merge by themselves.", hit: "merge by themselves", back: "Sure, both copies end up the same. The same sentence that neither of them wrote. Who notices?" },
    { say: "Show both versions and let them choose.", hit: "let them choose", back: "That's a merge dialog. The first line says no merge dialog. What else have you got?" },
  ],
  apple: [
    { say: "Strip names and IDs, then upload the events.", hit: "Strip names and IDs", back: "Home, work, and the gym at 6 am. I don't need a name to know who that is. What else?" },
    { say: "Add random noise on the phone before sending.", hit: "random noise", back: "Every phone reports every day. If I average a year of reports, the noise cancels out. What stops me?" },
    { say: "Add things up on the phone and send only the totals.", hit: "only the totals", back: "A total from one phone is still about one person. When does it stop being about them?" },
  ],
  netflix: [
    { say: "DNS moves everyone to the two healthy regions.", hit: "DNS moves everyone", back: "Some TVs hold on to the old address for minutes. What are those people looking at?" },
    { say: "Nothing stops. The video comes from a cache nearby.", hit: "Nothing stops", back: "Agreed, until they press next episode. What answers that request?" },
    { say: "The other regions scale up to take the load.", hit: "scale up", back: "Both at once, at Friday peak, with every client retrying. What falls over first?" },
  ],
  startup: [
    { say: "Go back to last month's model.", hit: "last month's model", back: "The data changed, not the model. Why would an older one do better on last week?" },
    { say: "Raise the threshold until precision is back.", hit: "until precision is back", back: "Precision's back. How much fraud are you letting through now, and who tells the partner?" },
    { say: "Check the inputs first. Something upstream moved.", hit: "Something upstream moved", back: "You find it in an hour: one field started arriving empty. You have three days. What do you ship?" },
  ],
};
