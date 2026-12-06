// Sample stations for the test build: four public communities and one private family.
// Members are sample people from the sky; board notes are about their lives together.
import type { MockSky } from './mock';
import type { Note, Person } from './notes.svelte';
import type { Station, StationModel } from './stations.svelte';
import { hash, rng } from '../universe/rng';

interface Theme {
  id: string;
  name: string;
  visibility: 'public' | 'private';
  model: StationModel;
  hue: number;
  members: [number, number];
  roots: string[];
  replies: string[];
}

/** letters between members, left on their station's board */
const LETTERS = [
  'Happy birthday, {first}. I hope this year is kinder to you than the last one.',
  '{first}, I never said thank you for that summer. Thank you.',
  'For when you land, {first}: I am so proud of you.',
  '{first}, open this when the thesis is done. You did it. I knew you would.',
  'Dear {first}, the garden came back this spring. So did I.',
  '{first}, I kept your scarf. I will give it back when you come home.',
];

const THEMES: Theme[] = [
  {
    id: 's1', name: 'Night Shift', visibility: 'public', model: 'rotor', hue: 205, members: [10, 14],
    roots: [
      'Twelve hours on the ward and a patient held my hand the whole last hour. Going home to sleep while everyone wakes up.',
      'Anyone else eat breakfast at 7pm? I have stopped explaining it to my family.',
      'Lost one tonight. She was 91 and her grandson sang to her. I will remember the song.',
      'New starter on my unit cried in the supply room. I told her I did the same in my first month. She did fine after.',
      'Four nights done. Sleeping until I forget what day it is.',
      'The sunrise from the car park after a hard shift is the only reason I still like mornings.',
      'Reminder to drink water. That is the whole note.',
      'My daughter drew me in my scrubs with a cape. It is on my locker now.',
      'Quiet night for once. Nobody say the word quiet.',
      'Passed my critical care exam. Studied on every break for a year. Thank you for the voice notes, all of you.',
      'A man brought cake for the whole night team because we looked after his wife last spring.',
      'Coffee at 3am tastes different. Not better. Just different.',
    ],
    replies: ['Sleep well, you earned it.', 'Same here.', 'Sending you the quiet kind of night.', 'That one will stay with you, in the good way.', 'Proud of you.', 'Drinking water now because of you.'],
  },
  {
    id: 's2', name: 'Class of 2014', visibility: 'public', model: 'round', hue: 32, members: [8, 12],
    roots: [
      'Ten years since we threw our hats. Half of us are on different continents now.',
      'Found our old class photo. Everyone looks about twelve.',
      'Got married last Saturday. Wished all of you were there.',
      'Who remembers the night the bus broke down on the way back from camp and we sang until morning?',
      'Our maths teacher retired this week. I sent her a card from all of us.',
      'Moved back home after six years away. The canteen is a phone shop now.',
      'Baby number two arrived. She has her grandmother\'s ears.',
      'Reunion next year? I will book the place if three of you say yes.',
      'Started my own bakery. Some of you said I would. I did not believe you.',
      'Thinking of Hafiz today. Five years. We still miss you, my friend.',
    ],
    replies: ['Congratulations!', 'Yes to the reunion.', 'I remember. My voice was gone for two days.', 'Miss you all.', 'Still have that photo on my wall.', 'He would be laughing at us right now.'],
  },
  {
    id: 's3', name: 'Sunday Kitchen', visibility: 'public', model: 'gangut', hue: 140, members: [9, 13],
    roots: [
      'Cooked for forty this Sunday. Ran out of rice at thirty-eight. The last two got double dessert.',
      'Our oldest guest asked for the recipe for my mother\'s soup. That has never happened before.',
      'Need two more volunteers for the 14th. Peeling only, no skills needed.',
      'A boy came back to say thank you. He has a job now and brought his first payslip to show us.',
      'Market gave us all the bruised tomatoes. Best sauce we have made.',
      'Learning to cook for one hundred is very different from cooking for four.',
      'We finally have a second stove. Thank you to everyone who chipped in.',
      'Rainy Sunday and more people than ever. Nobody went home hungry.',
      'Bring your own container next week, we are out of boxes.',
    ],
    replies: ['I can come on the 14th.', 'That boy made my week.', 'Save me the bruised ones next time too.', 'Count me in.', 'Thank you for doing this.'],
  },
  {
    id: 's4', name: 'First Year Away', visibility: 'public', model: 'a12', hue: 275, members: [6, 10],
    roots: [
      'Three months in a new country. Today the shopkeeper remembered my name.',
      'Called home and pretended everything is fine. It mostly is.',
      'Cooked my mother\'s curry from memory. It was wrong but it smelled like home.',
      'Snow for the first time in my life. I stood outside until my hands hurt.',
      'Failed my first exam here. Retake in March. Not giving up.',
      'Someone in my building left a note in my language on my door. I do not know who.',
      'Winter break and the dorm is empty. Anyone else staying?',
      'Made my first friend here. We met because we were both lost in the library.',
    ],
    replies: ['You will get the retake.', 'I am staying too.', 'That note, though.', 'It gets easier, I promise.', 'Wrong curry is still curry.'],
  },
  {
    id: 's5', name: 'The Rahman Family', visibility: 'private', model: 'colony', hue: 345, members: [6, 8],
    roots: [
      'Nenek is home from hospital. She asked for durian first thing.',
      'Raya plans: we are at Pak Long\'s this year. Bring the big pot.',
      'Aiman lost his first tooth and put it under the pillow with a drawing of a rocket.',
      'Found Atuk\'s old radio. It still works. Playing his station now.',
      'Flight lands Friday 6pm. Someone please bring the car seat.',
      'Mak, the kuih you sent survived the post. Barely.',
    ],
    replies: ['Alhamdulillah.', 'I will bring the car seat.', 'Save me one!', 'He would love that.', 'Miss you all.'],
  },
];

/** A soft picture made in code (no outside images): a sky in the station's colour, a low sun, some blur. */
function paint(seed: number, hue: number): string {
  if (typeof document === 'undefined') return '';
  const r = rng(seed);
  const c = document.createElement('canvas');
  c.width = 480; c.height = 360;
  const g = c.getContext('2d')!;
  const sky = g.createLinearGradient(0, 0, 0, 360);
  const h2 = (hue + 30 + r.next() * 60) % 360;
  sky.addColorStop(0, `hsl(${hue} 45% ${18 + r.next() * 12}%)`);
  sky.addColorStop(0.65, `hsl(${h2} 65% ${45 + r.next() * 15}%)`);
  sky.addColorStop(1, `hsl(${(h2 + 20) % 360} 70% 70%)`);
  g.fillStyle = sky; g.fillRect(0, 0, 480, 360);
  const sx = 80 + r.next() * 320, sy = 200 + r.next() * 80;
  const sun = g.createRadialGradient(sx, sy, 0, sx, sy, 140);
  sun.addColorStop(0, 'rgba(255,245,220,0.95)'); sun.addColorStop(0.15, 'rgba(255,220,170,0.6)'); sun.addColorStop(1, 'rgba(255,200,150,0)');
  g.fillStyle = sun; g.fillRect(0, 0, 480, 360);
  for (let i = 0; i < 26; i++) {
    const x = r.next() * 480, y = r.next() * 360, rad = 6 + r.next() * 26;
    const b = g.createRadialGradient(x, y, 0, x, y, rad);
    b.addColorStop(0, `hsla(${(hue + r.next() * 80) % 360} 80% 80% / ${0.15 + r.next() * 0.25})`); b.addColorStop(1, 'hsla(0 0% 100% / 0)');
    g.fillStyle = b; g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
  }
  // a dark horizon line, like rooftops or hills
  g.fillStyle = `hsl(${hue} 40% 8%)`;
  g.beginPath(); g.moveTo(0, 360);
  for (let x = 0; x <= 480; x += 24) g.lineTo(x, 300 + Math.sin(x * 0.02 + seed) * 14 + r.next() * 18);
  g.lineTo(480, 360); g.fill();
  return c.toDataURL('image/jpeg', 0.7);
}

/** The sample stations, and the notes on their boards. Fixed seed: the same for everyone. */
export function buildMockStations(sky: MockSky, now = Date.now()): { stations: Station[]; notes: Note[]; photos: Record<string, string> } {
  const r = rng(hash(2026, 12, 6, 77));
  const pick = <T,>(a: T[]) => a[Math.floor(r.next() * a.length)];
  const DAY = 24 * 3600_000;
  // stations sit beside real stars that already carry notes, so they are easy to come across
  const hosts = sky.places.filter((k) => k.startsWith('h:'));
  const used = new Set<string>();
  const stations: Station[] = [];
  const notes: Note[] = [];
  const photos: Record<string, string> = {};
  for (const t of THEMES) {
    let host = pick(hosts);
    while (used.has(host) && used.size < hosts.length) host = pick(hosts);
    used.add(host);
    const n = Math.floor(r.range(t.members[0], t.members[1] + 1));
    const people: Person[] = [];
    while (people.length < n) { const p = pick(sky.authors); if (!people.includes(p)) people.push(p); }
    const key = `st:${t.id}`;
    const roots: Note[] = [];
    // every board line, newest last, spread over the last three weeks
    t.roots.forEach((text, i) => {
      const at = now - (t.roots.length - i) * r.range(0.6, 2) * DAY;
      const note: Note = { id: `nst${t.id}-${i}`, star: key, author: pick(people), text, at };
      roots.push(note);
      notes.push(note);
      // members answer each other
      const k = r.next() < 0.6 ? Math.floor(r.range(1, 4)) : 0;
      for (let j = 0; j < k; j++) {
        let who = pick(people);
        if (who.id === note.author.id) who = pick(people);
        notes.push({ id: `nst${t.id}-${i}r${j}`, star: key, author: who, text: pick(t.replies), at: Math.min(now - 60_000, at + (j + 1) * r.range(0.5, 8) * 3600_000), parent: note.id });
      }
    });
    // a letter or two between members: some addressed (others see who it is for), some sealed for a while
    for (let j = 0, k = 1 + Math.floor(r.range(0, 2)); j < k; j++) {
      const from = pick(people); let to = pick(people);
      if (to.id === from.id) to = people[(people.indexOf(from) + 1) % people.length];
      const at = now - r.range(1, 18) * DAY;
      const letter: Note = { id: `nst${t.id}-L${j}`, star: key, author: from, at, to: to.id, text: pick(LETTERS).replaceAll('{first}', to.name.split(' ')[0]) };
      if (r.next() < 0.4) letter.opensAt = at + pick([30, 90, 365]) * DAY;
      notes.push(letter);
    }
    // a photo or two on the board
    for (let j = 0, k = 1 + Math.floor(r.range(0, 2)); j < k; j++) {
      const n = roots[Math.floor(r.range(0, roots.length))];
      const pic = paint(hash(2026, t.hue, j), t.hue);
      if (pic) photos[n.id] = pic;
    }
    const pins = [roots[Math.floor(r.range(0, roots.length))].id];
    if (r.next() < 0.5) { const p2 = roots[Math.floor(r.range(0, roots.length))].id; if (!pins.includes(p2)) pins.push(p2); }
    stations.push({
      id: t.id, key, name: t.name, host, founder: people[0].id, members: people.map((p) => p.id),
      can: { [people[1].id]: ['invite', 'pin'] }, visibility: t.visibility, look: { model: t.model, hue: t.hue },
      pins, invites: [], gatherings: [], createdAt: now - 60 * DAY,
    });
  }
  return { stations, notes, photos };
}
