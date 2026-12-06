// Sample people and notes for the test build, so the sky feels like a few thousand
// people use it each day: a third in the Milky Way, the rest across about 270 other galaxies. Generated from a fixed seed: the same sky for everyone,
// with times counted back from now so it always looks current. Notes are about
// people's lives, the reasons anyone leaves a note somewhere: not about the stars.
import * as THREE from 'three';
import type { Universe } from '../universe/Universe';
import type { Galaxy } from '../universe/galaxy';
import { ProcStars, procKey, type Cell } from '../universe/procStars';
import type { Note, Person } from './notes.svelte';
import { hash, rng } from '../universe/rng';

type Lang = 'en' | 'ms' | 'id' | 'es' | 'pt' | 'fr' | 'ja';
interface Region { w: number; lang: Lang; first: string[]; last: string[]; cities: string[] }

const REGIONS: Region[] = [
  { w: 6, lang: 'ms', first: ['Aina', 'Hafiz', 'Nurul', 'Amirul', 'Syafiqah', 'Izzat', 'Farah', 'Danial', 'Aisyah', 'Haziq', 'Balqis', 'Irfan', 'Hanis', 'Luqman'], last: ['Rahman', 'Ismail', 'Abdullah', 'Hassan', 'Yusof', 'Ahmad', 'Zakaria', 'Osman', 'Hamid', 'Salleh'], cities: ['Kuala Lumpur', 'Shah Alam', 'Johor Bahru', 'Kota Bharu', 'Kuching', 'Ipoh', 'Kota Kinabalu'] },
  { w: 3, lang: 'en', first: ['Wei Jie', 'Mei Ling', 'Jun Hao', 'Xin Yi', 'Kai Wen', 'Pei Shan', 'Zhi Hao', 'Hui Min', 'Jia Hui'], last: ['Tan', 'Lim', 'Lee', 'Wong', 'Ng', 'Chong', 'Ong', 'Teh', 'Goh'], cities: ['Penang', 'Kuala Lumpur', 'Ipoh', 'Klang', 'Melaka', 'Singapore'] },
  { w: 2, lang: 'en', first: ['Kavitha', 'Arun', 'Shalini', 'Vikneswaran', 'Priya', 'Ganesh', 'Thivya', 'Suresh', 'Deepa'], last: ['Raj', 'Muthu', 'Pillai', 'Subramaniam', 'Krishnan', 'Nair', 'Govindasamy'], cities: ['Klang', 'Seremban', 'Kuala Lumpur', 'Penang', 'Singapore'] },
  { w: 5, lang: 'id', first: ['Putri', 'Rizky', 'Dewi', 'Bayu', 'Ayu', 'Fajar', 'Sari', 'Dimas', 'Intan', 'Galih', 'Nadia', 'Reza'], last: ['Pratama', 'Santoso', 'Wijaya', 'Saputra', 'Lestari', 'Hidayat', 'Nugroho', 'Kusuma', 'Siregar'], cities: ['Jakarta', 'Bandung', 'Surabaya', 'Yogyakarta', 'Medan', 'Makassar', 'Denpasar'] },
  { w: 4, lang: 'en', first: ['Bea', 'Paolo', 'Jasmine', 'Miguel', 'Trisha', 'Carlo', 'Angela', 'Jerome', 'Kaye', 'Joshua', 'Rica'], last: ['Santos', 'Reyes', 'Cruz', 'Bautista', 'Garcia', 'Mendoza', 'Villanueva', 'Dela Cruz', 'Aquino'], cities: ['Manila', 'Quezon City', 'Cebu', 'Davao', 'Iloilo', 'Baguio'] },
  { w: 4, lang: 'ja', first: ['Yuki', 'Haruto', 'Aoi', 'Sota', 'Mio', 'Ren', 'Sakura', 'Kaito', 'Hina', 'Daichi', 'Emi'], last: ['Sato', 'Suzuki', 'Takahashi', 'Tanaka', 'Watanabe', 'Ito', 'Nakamura', 'Kobayashi', 'Yamamoto'], cities: ['Tokyo', 'Osaka', 'Sapporo', 'Fukuoka', 'Nagoya', 'Sendai', 'Kyoto'] },
  { w: 3, lang: 'en', first: ['Jiwoo', 'Minjun', 'Seoyeon', 'Hyunwoo', 'Yuna', 'Doyoon', 'Jisoo', 'Taeyang', 'Eunji'], last: ['Kim', 'Lee', 'Park', 'Choi', 'Jung', 'Kang', 'Yoon', 'Han'], cities: ['Seoul', 'Busan', 'Incheon', 'Daegu', 'Daejeon', 'Gwangju'] },
  { w: 3, lang: 'en', first: ['Yifan', 'Xiaoyu', 'Haoran', 'Jiayi', 'Zihan', 'Yuxuan', 'Chenxi', 'Ruoxi', 'Kevin', 'Vivian'], last: ['Wang', 'Li', 'Zhang', 'Liu', 'Chen', 'Yang', 'Huang', 'Zhou', 'Lin'], cities: ['Shanghai', 'Taipei', 'Hong Kong', 'Shenzhen', 'Chengdu', 'Hangzhou', 'Kaohsiung'] },
  { w: 8, lang: 'en', first: ['Aarav', 'Ananya', 'Rohan', 'Ishita', 'Kabir', 'Meera', 'Arjun', 'Diya', 'Vikram', 'Sneha', 'Aditya', 'Pooja', 'Nikhil', 'Tanvi'], last: ['Sharma', 'Iyer', 'Reddy', 'Patel', 'Gupta', 'Menon', 'Nair', 'Kulkarni', 'Singh', 'Das', 'Joshi'], cities: ['Mumbai', 'Bengaluru', 'Pune', 'Chennai', 'Delhi', 'Hyderabad', 'Kochi', 'Kolkata', 'Jaipur'] },
  { w: 3, lang: 'en', first: ['Ayesha', 'Hamza', 'Fatima', 'Bilal', 'Zainab', 'Usman', 'Nusrat', 'Tanvir', 'Sadia', 'Imran'], last: ['Khan', 'Malik', 'Hussain', 'Chowdhury', 'Ahmed', 'Qureshi', 'Rahman', 'Siddiqui'], cities: ['Lahore', 'Karachi', 'Islamabad', 'Dhaka', 'Chittagong', 'Sylhet'] },
  { w: 2, lang: 'en', first: ['Linh', 'Minh', 'Thao', 'Duc', 'Nhi', 'Anh', 'Huy', 'Trang'], last: ['Nguyen', 'Tran', 'Le', 'Pham', 'Vo', 'Hoang', 'Dang'], cities: ['Hanoi', 'Ho Chi Minh City', 'Da Nang', 'Hue'] },
  { w: 2, lang: 'en', first: ['Ploy', 'Nattapong', 'Pim', 'Somchai', 'Kanya', 'Thanawat', 'Mint'], last: ['Suksai', 'Chaiyaporn', 'Wongsakul', 'Srisuk', 'Boonmee', 'Saetang'], cities: ['Bangkok', 'Chiang Mai', 'Khon Kaen', 'Phuket'] },
  { w: 4, lang: 'en', first: ['Chiamaka', 'Tunde', 'Ngozi', 'Emeka', 'Adaeze', 'Kwame', 'Ama', 'Yaw', 'Folake', 'Ifeoma', 'Kofi', 'Esi'], last: ['Okafor', 'Adeyemi', 'Okonkwo', 'Balogun', 'Mensah', 'Owusu', 'Nwosu', 'Eze', 'Boateng'], cities: ['Lagos', 'Abuja', 'Ibadan', 'Enugu', 'Accra', 'Kumasi', 'Port Harcourt'] },
  { w: 3, lang: 'en', first: ['Wanjiru', 'Otieno', 'Achieng', 'Kamau', 'Thandiwe', 'Sipho', 'Lerato', 'Zanele', 'Baraka'], last: ['Mwangi', 'Odhiambo', 'Kariuki', 'Nkosi', 'Dlamini', 'Mokoena', 'Naidoo', 'Wambui'], cities: ['Nairobi', 'Mombasa', 'Kisumu', 'Johannesburg', 'Cape Town', 'Durban'] },
  { w: 3, lang: 'en', first: ['Omar', 'Layla', 'Yousef', 'Nour', 'Karim', 'Salma', 'Hassan', 'Mariam', 'Tariq', 'Rania'], last: ['Haddad', 'Mansour', 'Khalil', 'Saleh', 'Nasser', 'Aziz', 'Farouk'], cities: ['Cairo', 'Amman', 'Beirut', 'Dubai', 'Casablanca', 'Tunis', 'Doha'] },
  { w: 1, lang: 'en', first: ['Emre', 'Elif', 'Zeynep', 'Burak', 'Defne', 'Can'], last: ['Yılmaz', 'Demir', 'Kaya', 'Şahin', 'Çelik', 'Aydın'], cities: ['Istanbul', 'Ankara', 'Izmir'] },
  { w: 5, lang: 'pt', first: ['Mariana', 'Gabriel', 'Beatriz', 'Lucas', 'Larissa', 'Thiago', 'Camila', 'Rafael', 'Inês', 'João', 'Ana Clara'], last: ['Silva', 'Santos', 'Oliveira', 'Souza', 'Costa', 'Ferreira', 'Almeida', 'Pereira', 'Carvalho'], cities: ['São Paulo', 'Rio de Janeiro', 'Belo Horizonte', 'Recife', 'Porto Alegre', 'Curitiba', 'Lisbon', 'Porto'] },
  { w: 6, lang: 'es', first: ['Sofía', 'Mateo', 'Valentina', 'Diego', 'Camila', 'Santiago', 'Lucía', 'Joaquín', 'Isabella', 'Andrés', 'Carmen', 'Pablo'], last: ['García', 'Rodríguez', 'Martínez', 'López', 'Hernández', 'González', 'Pérez', 'Ramírez', 'Torres', 'Flores'], cities: ['Mexico City', 'Guadalajara', 'Bogotá', 'Medellín', 'Buenos Aires', 'Santiago', 'Lima', 'Madrid', 'Barcelona', 'Valencia', 'Sevilla'] },
  { w: 4, lang: 'fr', first: ['Camille', 'Hugo', 'Léa', 'Louis', 'Chloé', 'Théo', 'Manon', 'Jules', 'Sanne', 'Daan', 'Lotte', 'Inès'], last: ['Martin', 'Bernard', 'Dubois', 'Moreau', 'Laurent', 'Lefebvre', 'de Vries', 'Jansen', 'Peeters', 'Girard'], cities: ['Paris', 'Lyon', 'Marseille', 'Bordeaux', 'Montréal', 'Brussels', 'Amsterdam', 'Utrecht', 'Nantes'] },
  { w: 5, lang: 'en', first: ['Lukas', 'Anna', 'Felix', 'Lena', 'Jonas', 'Marie', 'Emil', 'Ingrid', 'Sofia', 'Kasia', 'Piotr', 'Freja', 'Mats'], last: ['Müller', 'Schmidt', 'Fischer', 'Weber', 'Becker', 'Hansen', 'Lindqvist', 'Nowak', 'Kowalski', 'Andersen', 'Berg'], cities: ['Berlin', 'Hamburg', 'Munich', 'Vienna', 'Zurich', 'Copenhagen', 'Stockholm', 'Oslo', 'Warsaw', 'Kraków', 'Helsinki'] },
  { w: 2, lang: 'en', first: ['Giulia', 'Marco', 'Chiara', 'Luca', 'Francesca', 'Matteo', 'Sara'], last: ['Rossi', 'Russo', 'Ferrari', 'Esposito', 'Bianchi', 'Romano', 'Colombo'], cities: ['Rome', 'Milan', 'Naples', 'Turin', 'Bologna', 'Florence'] },
  { w: 6, lang: 'en', first: ['Olivia', 'Harry', 'Amelia', 'Jack', 'Isla', 'Oliver', 'Freya', 'Callum', 'Niamh', 'Ciarán', 'Ellie', 'Rhys', 'Sophie'], last: ['Smith', 'Jones', 'Taylor', 'Brown', 'Evans', 'Walsh', 'Murphy', "O'Brien", 'Hughes', 'Clarke', 'Patel'], cities: ['London', 'Manchester', 'Leeds', 'Glasgow', 'Edinburgh', 'Bristol', 'Cardiff', 'Dublin', 'Cork', 'Belfast'] },
  { w: 10, lang: 'en', first: ['Emma', 'Liam', 'Ava', 'Noah', 'Madison', 'Ethan', 'Chloe', 'Marcus', 'Jasmine', 'Tyler', 'Hannah', 'Jordan', 'Destiny', 'Caleb', 'Kayla', 'Andre', 'Megan', 'Luis'], last: ['Johnson', 'Williams', 'Miller', 'Davis', 'Wilson', 'Anderson', 'Thompson', 'Robinson', 'Jackson', 'Martinez', 'Nguyen', 'Kim', 'Clark', 'Lewis', 'Brooks'], cities: ['Chicago', 'Austin', 'Denver', 'Seattle', 'Atlanta', 'Portland', 'Brooklyn', 'Phoenix', 'Minneapolis', 'Nashville', 'San Diego', 'Columbus', 'Toronto', 'Vancouver', 'Calgary', 'Halifax'] },
  { w: 3, lang: 'en', first: ['Charlotte', 'Lachlan', 'Ruby', 'Mitchell', 'Matilda', 'Hamish', 'Aroha', 'Tane', 'Zoe'], last: ['Wilson', 'Thompson', 'Walker', 'White', 'Harris', 'Ngata', 'Parata', 'Kelly'], cities: ['Melbourne', 'Sydney', 'Brisbane', 'Perth', 'Adelaide', 'Hobart', 'Auckland', 'Wellington', 'Christchurch'] },
];

// ---------- what people write ----------

type Purpose =
  | 'memorial' | 'pet' | 'gratitude' | 'love' | 'distance' | 'heartbreak' | 'milestone' | 'anxiety' | 'night'
  | 'future' | 'strangers' | 'wish' | 'confession' | 'joy' | 'advice' | 'question' | 'homesick' | 'recovery'
  | 'parent' | 'birthday' | 'humour';

const WEIGHTS: Record<Purpose, number> = {
  memorial: 9, pet: 4, gratitude: 7, love: 7, distance: 4, heartbreak: 6, milestone: 10, anxiety: 8, night: 7,
  future: 5, strangers: 8, wish: 5, confession: 4, joy: 9, advice: 5, question: 6, homesick: 5, recovery: 3,
  parent: 4, birthday: 4, humour: 5,
};

const ROOTS: Record<Exclude<Purpose, 'question'>, string[]> = {
  memorial: [
    "{relcap}, it's been {n} years today. I still pick up the phone to call you sometimes.",
    'Lost my {rel} on {dayname}. Didn\'t know where else to put this. Love you, always.',
    'For {fname}. You would have been {age} today. We had cake anyway.',
    "Grandma's recipe book lives on my counter now. Made her {dish} tonight and it tasted almost right.",
    'First Christmas without Dad. Leaving this here so the day has somewhere to go.',
    'To my brother: I kept your old jacket. It still smells like the garage.',
    'Mum, the garden came back this spring. Your roses too.',
    "{fname}, we scattered your ashes at the beach like you wanted. The sea was flat and gold. You'd have laughed at us crying.",
    'Hospice nurse here. Lost a patient tonight who held my hand and told me to go travel. Writing it down so I remember.',
    'Every year on this date I pick a new star for you. This one is yours, {relcap}.',
    'Dad would have hated how much I talk about him now. Too bad, Dad.',
    'My best friend died at {age}. I still save funny videos to send her.',
    'Grandpa, I finally fixed the radio you gave me. It plays the old station. You were right, it was the fuse.',
    "Two years since we lost {fname}. The group chat still has his name in it. Nobody wants to be the one to remove it.",
  ],
  pet: [
    '{pet} went to sleep this morning. Fourteen years of being followed to the bathroom. The house is so quiet.',
    'Goodbye, {pet}. Best {petkind} who ever stole a sandwich.',
    'Adopted a senior {petkind} today. Her name is {pet} and she already owns the sofa.',
    "{pet} has been gone a year. I still step over the spot where she used to sleep.",
    "If there's a place for dogs who loved too hard, {pet} is running laps there.",
    'Our {petkind} {pet} learned to open the fridge. Send help.',
    'Fostering kittens for the first time. There are five. I have named them all after cheeses.',
  ],
  gratitude: [
    "To the stranger at the bus stop who gave me their umbrella on {dayname}: I didn't get your name. Thank you.",
    "Thank you to the {job} who covered my shift so I could see my kid's recital.",
    "My teacher in year six told me I was good at writing. I'm 31 now and just published my first story. Thank you, Mrs {lname}.",
    'Mum worked two jobs so I could study. I graduate next week. This one is for her.',
    'To the nurse on the night shift who sat with my dad when I couldn\'t be there: I think about you a lot.',
    "To the guy who jumped my car in the rain outside the supermarket in {city}: you're a legend.",
    'Grateful for small things today: hot shower, clean sheets, my sister answering on the first ring.',
    'Thank you to whoever left a note here last week saying "you\'re doing better than you think". I needed that.',
    'My neighbour has been bringing my grandmother soup every Thursday for a year and never mentioned it. I found out today.',
  ],
  love: [
    '{fname}, ten years ago you spilled coffee on me. Best accident of my life.',
    "Proposing tomorrow. If you're reading this, wish me luck. Ring is in my sock drawer.",
    'She said yes!!! Leaving this here forever.',
    'To my wife: thank you for laughing at the same dumb joke for {n} years.',
    'We met on a delayed train to {city2}. Married {n} years now. Still blame the railway.',
    'I love you in the boring way too. Dishes, groceries, Tuesdays. All of it.',
    'Our first apartment had no heating and a broken window. Best winter ever.',
    'Anniversary today. {n} years, two kids, one very confused cat.',
    "{fname} still leaves me notes in my lunchbox. We're 58.",
  ],
  distance: [
    "{fname} is {hours} hours ahead of me. Leaving this so we're looking at the same thing tonight.",
    'Long distance, day {days}. {n} days until I see you. Counting.',
    "Hi {fname}. It's morning for you. Eat breakfast, you always skip it.",
    'Visa approved. Moving to {city2} to be with him in March. Terrified and so happy.',
    'Video call dropped again. Wrote this instead. Miss you. {city2} is too far.',
  ],
  heartbreak: [
    'Deleted the photos today. Kept one. Baby steps.',
    'We broke up on a Tuesday. Nobody tells you how normal the next morning is.',
    "If you're reading this, {fname}: I hope you're happy. I mean it, mostly.",
    "{n} years. Signed the papers today. Going to get dumplings alone and that's fine.",
    "Unfollowed, muted, archived. Still checked. Tomorrow I won't.",
    'Turns out you can love someone and still have to leave.',
    'Wrote him a long message, then wrote it here instead. Feels better here.',
  ],
  milestone: [
    'Got the job!!! After 47 applications. Leaving this here to remember the feeling.',
    "First day as a {job} tomorrow. Shirt is ironed. Lunch is packed. I'm 34 and nervous like a kid.",
    'Passed my driving test on the fourth try. Fourth!',
    'Graduated today. First in my family to finish university.',
    'Our daughter was born at {time} this morning. 3.1 kg of perfect. Her name is {fname}.',
    'Paid off my last student loan today. {n} years. Bought myself an expensive coffee to celebrate.',
    'Moved into my own place in {city}. No furniture yet, just a mattress and a lot of pride.',
    'Defended my PhD! Five years of my life in 214 pages.',
    'Quit my job to open a bakery. Doors open {dayname}. Please let people like bread.',
    'Ran my first 10k today. Slowly. But all of it.',
    'Got my citizenship today after nine years. Home is official.',
    'Promoted to head nurse. My mum was a nurse too. Wish she could see the badge.',
  ],
  anxiety: [
    "{exam} tomorrow at 9. If I pass I'll come back and write here. If I don't, I'll also come back.",
    'Panic attack in the office toilet today. Went back out and finished the presentation. Counting it as a win.',
    "Waiting on biopsy results. Leaving this here so I'm not holding it alone.",
    "If you're scared today too: breathe in for four, out for six. It helps a bit.",
    "Interview in {city2} tomorrow. Please let me not say 'you too' when they say good luck.",
    'My therapist says to write down one good thing a day. Today: the sky was clear enough to come here.',
    'Started meds this month. Feeling like myself again, slowly. Not ashamed to say it.',
    'Results come out on {dayname}. I have refreshed the page 300 times.',
  ],
  night: [
    '{time} and the baby finally fell asleep. Hi to anyone else awake.',
    "Night shift on the ward. Quiet so far. Don't say it out loud.",
    "{time} in {city} and I can't sleep again. Leaving this here for whoever's also up.",
    'Delivery rider in {city}. Last drop of the night. Rain stopped. Small mercies.',
    "Can't sleep, so I'm flying around reading strangers' notes. You're all lovely.",
    'Studying at {time} with cold coffee. This is fine.',
    'Security guard, empty mall, {time}. This is my favourite part of the night.',
  ],
  future: [
    'Note to myself in {year}: did you ever learn to say no? Hope so.',
    'Future me: I hope you still call Mum on Sundays.',
    "Time capsule. I'm 19, broke, and very happy. Coming back in ten years to see what changed.",
    "If I'm reading this in {year}, I hope the knee healed and you kept dancing.",
    'To my future kid: your mum used to fly around at night leaving notes on stars. Ask me about it.',
    'Coming back here every birthday. Year one: still figuring it out.',
  ],
  strangers: [
    "Whoever reads this: you're doing better than you think.",
    "If today was hard, it's almost over. Drink some water.",
    'To the next person here: I hope your coffee is exactly the right temperature tomorrow.',
    'You matter. Not in a poster way. In a real, someone-would-notice way.',
    "Leaving a little kindness on {place} for whoever needs it. Take it, it's free.",
    "Hello stranger. I don't know you but I'm rooting for you.",
    "If you're lonely right now, I'm here too. That's two of us.",
    'Someone out there is glad you exist. Today it is me.',
  ],
  wish: [
    "I wish my dad could see me now. I think he'd be proud. I'm trying to be.",
    'Wishing for a quiet year. Nothing big. Just quiet.',
    "Hoping my sister's surgery goes well on {dayname}. Please send good thoughts.",
    'One wish: that my grandma remembers my name next time I visit.',
    'I want to see the northern lights before I turn 40. Writing it here makes it a plan.',
    "Hoping the IVF works this time. Third try. Leaving my hope here where it's safe.",
  ],
  confession: [
    'I never told anyone, but I was the one who broke the vase in 2009. Sorry, Mum.',
    "I still pretend to like my job. I'm going to stop pretending soon.",
    "I was short with a cashier today and I've been thinking about it all night. Sorry. You didn't deserve that.",
    'Confession: I cried at the end of a cereal advert. Twice.',
    "I'm proud of myself and I'm not used to saying that.",
    "To the friend I stopped texting back: it wasn't you. I wasn't okay. I'm sorry.",
  ],
  joy: [
    'The old man next door waved at me today. Six months and he finally waved.',
    'Found money in my winter coat. Best day this week.',
    'Bus was on time, rain stopped, and they had my favourite bread. Writing it down.',
    "My plant grew a new leaf. I'm unreasonably happy about it.",
    'Made {dish} from scratch and nobody at home said a word because they were too busy eating.',
    'First warm evening of the year in {city}. Everyone is outside. Love that.',
    'My kid said the moon was following our car to make sure we got home safe.',
    'Fixed the leaking tap by myself with a video tutorial. I am unstoppable.',
    'Saw a street cat sleeping in a flower pot on my way home. That was the whole day and it was enough.',
  ],
  advice: [
    'Call your grandparents. Ask them what they were like when they were young. Record it.',
    'Learned the hard way: back up your photos.',
    'Unsolicited advice: the job will not love you back. Go home on time.',
    'Wear sunscreen, drink water, forgive people faster.',
    'Rent the cheap apartment, buy the good mattress.',
    "You can start over at 40. I did. Best decision I've made.",
  ],
  homesick: [
    'Moved to {city2} for work. Missing the noise of home. Even the traffic.',
    'Mum sent a box of snacks from home. Ate half on the stairs before I got inside.',
    'Five years abroad. I still convert prices back to home money in my head.',
    "It's Eid and I'm far from family. Video called everyone. The kids showed me their new clothes.",
    'First Christmas away, in {city2}. Found a restaurant that makes it like home. Almost.',
    'Smelled someone cooking {dish} in the hallway and had to sit down for a minute.',
  ],
  recovery: [
    'One year cancer free today.',
    "{days} days without a drink. Writing it so I can't pretend I didn't.",
    'Walked to the end of the street today without the cane. Physio, you were right.',
    'Back at work after burnout. Going slower this time. On purpose.',
    'Last chemo session done. Rang the bell. Cried in the car park.',
  ],
  parent: [
    "My son asked why the sky is dark if there are so many stars. I didn't know. We looked it up together.",
    "First day of school today. She didn't look back once. I cried enough for both of us.",
    "Being a single dad is hard and also the best thing I've ever done.",
    "Our baby slept six hours straight. We don't know what to do with ourselves.",
    "Teenager said 'thanks, Mum' without being asked. Marking the date.",
  ],
  birthday: [
    'Happy birthday to me. {age} today. Spent it exactly how I wanted: alone, with cake.',
    'Happy birthday, {fname}. Wish I could have been there.',
    'Turning 30 tomorrow. Nervous for no reason. Leaving 29 here.',
    "Happy birthday, Mum. You don't look a day over {age2}.",
  ],
  humour: [
    "Accidentally replied-all to the whole company with 'lol ok'. Leaving this here, never going back to work.",
    "Flew all the way out here and I'm still thinking about something I said in a meeting in 2017.",
    'My cat knocked my phone off the table to get my attention. It worked. She wanted nothing.',
    'Day 3 of trying to make sourdough. The starter has a name now. It is Gerald.',
    'Parked my car, forgot where. Found this place instead.',
    'I came here to feel small and peaceful. Got distracted reading everyone\'s drama. No regrets.',
  ],
};

const QUESTIONS: { q: string; a: string[] }[] = [
  { q: "What's a song that always fixes your mood?", a: ['Anything my dad played in the car on Sundays.', 'Dancing Queen. No shame.', 'Honestly, rain sounds.', 'The one from my wedding. Every time.', 'Whatever my sister is blasting in the next room.'] },
  { q: 'Anyone else here because they can\'t sleep?', a: ['Yes. Hi.', 'Every night lately.', 'Night shift, so technically this is my lunch break.', 'Here. Baby is teething.'] },
  { q: "What's the best advice anyone ever gave you?", a: ["'You don't have to set yourself on fire to keep others warm.'", 'My grandpa: always tip, always say thank you to the driver.', 'Done is better than perfect.', 'Sleep on it. Almost everything looks different in the morning.'] },
  { q: 'How do you get over someone? Asking for me.', a: ['Time, and deleting the playlist.', "You don't get over, you get through.", 'Get a haircut and a hobby. Works more than you\'d think.', 'Let yourself be sad for a while. Then call a friend.'] },
  { q: 'Where is everyone writing from tonight?', a: ['{mycity}, in bed.', '{mycity}! Hello!', 'Night bus in {mycity}.', 'Kitchen floor in {mycity}, long story.'] },
  { q: 'What made you smile today?', a: ['A dog in a raincoat.', 'My nephew learned to say my name.', 'Someone held the lift for me.', 'This question did.'] },
  { q: 'Is it too late to change careers at 35?', a: ['Switched at 38. Not too late.', 'No. Do it.', 'Went back to uni at 41. Best decision.', 'It is never too late, it just feels like it.'] },
  { q: "What's one small thing you're proud of this week?", a: ['Answered every email. Every one.', 'Went for a walk every day.', 'Told my boss no, politely.', 'Cooked instead of ordering in. Three times!'] },
];

const REPLIES: Partial<Record<Purpose, string[]>> & { generic: string[] } = {
  generic: [
    'This made my day.', 'Saving this one.', 'Thank you for writing this.', 'Needed to read this today.', 'Hello from {mycity}!',
    'Same.', 'Came here because of the glow. Glad I did.', 'Thinking of you.', 'Sending love from {mycity}.', 'This is lovely.',
  ],
  memorial: [
    'Sending you a hug from {mycity}.', "Lost my dad last year. It doesn't get smaller, you just grow around it.", 'They sound wonderful.',
    'Lighting a candle tonight for them.', 'Thank you for sharing this. Holding you in my thoughts.', "Same date for me. You're not alone today.",
  ],
  pet: ["They knew they were loved. That's everything.", 'Ours went in March. The quiet house is the hardest part.', 'Run free, {pet}.', 'Okay, this one got me.'],
  milestone: ['Congratulations!!', 'You earned this.', 'So happy for you, stranger.', 'Huge. Well done.', 'Proud of you, whoever you are.', 'This is the best news I\'ve read all week.'],
  anxiety: ["You've got this.", 'Good luck! Come back and tell us how it went.', 'Sleep is part of studying. Close the books.', 'Rooting for you from {mycity}.', 'Thinking of you. Whatever happens, you showed up.'],
  night: ['Also awake. Hi.', 'Night shift solidarity.', 'Drink some water and be kind to yourself.', 'Same here in {mycity}.', 'Go to sleep! (says me, also awake)'],
  love: ['This is lovely.', 'Goals.', 'Okay I teared up on the train.', 'Congratulations to you both!'],
  heartbreak: ["It gets lighter. Not today, but it does.", 'Future you will thank you.', 'You deserved better.', 'Been there. Eat something warm.', 'Proud of you for writing it here instead of sending it.'],
  homesick: ['Hi from {mycity}! Same feeling.', 'Same boat. Call your mum today.', 'Home is going to be so happy to see you.'],
  recovery: ['This is huge. Well done.', 'So proud of you.', 'Keep going. One day at a time.'],
  wish: ['Sending good thoughts.', 'Hoping with you.', 'Fingers crossed from {mycity}.'],
  strangers: ['Needed this. Thank you.', 'Right back at you.', 'Taking it. Thank you.'],
  confession: ['We all have one of those days.', 'Being sorry is the important part.', 'Proud of you too.'],
};

const FOLLOW_UPS = ['Thank you, really.', 'This means a lot. Thank you.', "I didn't expect anyone to reply. Thank you.", 'Okay now I\'m crying.', 'Saving all of these.'];
const UPDATES = ['Update: I passed!!', 'Update: it went well. Thank you all.', 'Update: results were clear.', 'Update: got the call. Starting next month!'];

const LOCAL: Record<Exclude<Lang, 'en'>, { roots: string[]; replies: string[] }> = {
  ms: {
    roots: ['Rindu arwah {relms}. Al-Fatihah.', 'Esok exam. Doakan saya ya.', 'Baru dapat kerja pertama. Alhamdulillah.', 'Kalau awak baca ni, jaga diri baik-baik.', 'Pukul 3 pagi, tak boleh tidur lagi.', 'Selamat hari jadi, {fname}. Semoga panjang umur.', 'Raya tahun ni jauh dari keluarga. Rindu rendang mak.'],
    replies: ['Aamiin.', 'Semoga dipermudahkan!', 'Tahniah!', 'Al-Fatihah.', 'Sama, tak boleh tidur juga.'],
  },
  id: {
    roots: ['Kangen rumah. Kangen masakan ibu.', 'Semoga tahun ini lebih baik dari kemarin.', 'Buat siapa pun yang baca ini: kamu hebat sudah bertahan sejauh ini.', 'Akhirnya lulus sidang skripsi!', 'Lagi begadang ngerjain tugas. Ada yang sama?'],
    replies: ['Semangat!', 'Selamat ya!', 'Sama, aku juga.', 'Peluk dari jauh.'],
  },
  es: {
    roots: ['Para mi abuela, que me enseñó a mirar el cielo. Te extraño.', 'Hoy me dieron el trabajo. Todavía no me lo creo.', 'Si estás leyendo esto a las 3 de la mañana: vete a dormir, mañana será mejor.', 'Mañana me mudo a {city2}. Miedo y ganas a partes iguales.', 'Feliz cumpleaños, {fname}. Ojalá estuvieras aquí.'],
    replies: ['¡Felicidades!', 'Un abrazo fuerte.', 'Mucho ánimo.', 'Qué bonito.'],
  },
  pt: {
    roots: ['Saudade da minha avó. Hoje fiz o bolo dela.', 'Passei na prova! Depois de três tentativas.', 'Quem ler isso: bebe água e descansa um pouco.', 'Primeira noite no apartamento novo. Silêncio estranho.'],
    replies: ['Parabéns!!', 'Força.', 'Que lindo.', 'Abraço daqui de {mycity}.'],
  },
  fr: {
    roots: ['Pour mon père. Tu me manques tous les jours.', "J'ai enfin démissionné. On verra bien.", "Il est 2h du matin et je pense encore à toi.", 'Premier jour à {city2} demain. Souhaitez-moi bonne chance.'],
    replies: ['Bonne chance !', 'Courage.', 'Bravo !', 'Gros câlin.'],
  },
  ja: {
    roots: ['おばあちゃん、ありがとう。ずっと忘れないよ。', '明日は試験。がんばります。', '夜勤明け。今日もお疲れさま、自分。', '誰かがこれを読んでくれたら、それだけでうれしい。'],
    replies: ['がんばって！', 'お疲れさまです。', 'おめでとう！'],
  },
};

const SLOTS: Record<string, string[]> = {
  rel: ['mum', 'mom', 'dad', 'grandma', 'grandpa', 'nan', 'uncle', 'aunt', 'brother', 'sister', 'best friend'],
  relcap: ['Mum', 'Mom', 'Dad', 'Grandma', 'Grandpa', 'Nan', 'Nana', 'Papa'],
  relms: ['abah', 'mak', 'atuk', 'nenek', 'tok wan'],
  pet: ['Biscuit', 'Milo', 'Luna', 'Oreo', 'Coco', 'Mochi', 'Bella', 'Max', 'Pepper', 'Kopi', 'Simba', 'Nala', 'Tofu', 'Charlie', 'Ginger', 'Bruno'],
  petkind: ['dog', 'cat', 'old dog', 'cat', 'rabbit'],
  dish: ['curry', 'chicken soup', 'fried rice', 'apple pie', 'dumplings', 'rendang', 'banana bread', 'adobo', 'lasagna', 'jollof', 'dal', 'ramen', 'empanadas'],
  exam: ['Finals', 'My thesis defence', 'The bar exam', 'My driving test', 'Board exams', 'My last exam', 'The nursing exam'],
  job: ['nurse', 'teacher', 'paramedic', 'software engineer', 'barista', 'junior doctor', 'line cook', 'social worker', 'electrician', 'accountant'],
  time: ['2am', '3am', '3:40am', '4am', 'Midnight', '1am', '5am'],
  dayname: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
};

// ---------- building it ----------

const DAY = 86400_000;
const DAYS = 14;

export interface MockSky { authors: Person[]; notes: Note[]; places: string[] }

const strip = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z]/g, '').toLowerCase();

export function buildMockSky(u: Universe, now = Date.now()): MockSky {
  const r = rng(hash(2026, 12, 6, 1000));
  const pick = <T,>(a: T[]) => a[Math.floor(r.next() * a.length)];
  const weighted = <T,>(items: T[], w: (t: T) => number) => {
    const total = items.reduce((s, t) => s + w(t), 0);
    let x = r.next() * total;
    for (const t of items) { x -= w(t); if (x <= 0) return t; }
    return items[items.length - 1];
  };

  // people: about 5,600 of them, from everywhere
  const handles = new Set<string>();
  const authors: (Person & { region: Region; local: boolean })[] = [];
  for (let i = 0; i < 5600; i++) {
    const region = weighted(REGIONS, (g) => g.w);
    const first = pick(region.first), last = pick(region.last);
    const style = r.next();
    let handle = style < 0.45 ? strip(first) : style < 0.7 ? `${strip(first)}.${strip(last).slice(0, 1)}` : style < 0.85 ? `${strip(first)}${strip(last)}` : `${strip(first)}_${Math.floor(r.range(80, 100)) % 100}`;
    while (handles.has(handle)) handle = `${handle}${Math.floor(r.range(1, 10))}`;
    handles.add(handle);
    authors.push({ id: `u-${handle}`, name: `${first} ${last}`, handle, place: r.next() < 0.85 ? pick(region.cities) : '', region, local: region.lang !== 'en' && r.next() < 0.3 });
  }
  // a few people write a lot, most write now and then
  const activity = authors.map((_, i) => 1 / Math.pow(i + 8, 0.8));
  // cumulative weights, so picking someone is a binary search, not a scan
  const cum: number[] = [];
  activity.reduce((s, w, i) => (cum[i] = s + w), 0);

  // places: famous bright stars most, then any star nearby, some far, some galaxies
  const famous = u.stars.names.filter((n) => n.p && n.m < 3).sort((a, b) => a.m - b.m).map((n) => `h:${n.i}`);
  const f = u.stars.f32;
  const nearStars: string[] = [], farStars: string[] = [];
  for (let i = 0; i < u.stars.count; i += 3) {
    const d = Math.hypot(f[i * 5], f[i * 5 + 1], f[i * 5 + 2]);
    if (d < 60) nearStars.push(`h:${i}`);
    else if (d < 400 && farStars.length < 6000) farStars.push(`h:${i}`);
  }
  const galaxyNames = /Andromeda|Magellanic|Triangulum|Whirlpool|Sombrero|Pinwheel|Centaurus A|Bode|Cigar|Black Eye|Sculptor/;
  const named = Object.entries(u.cat.names).filter(([, n]) => galaxyNames.test(n)).map(([i]) => +i);
  // other real galaxies: big enough to be worth visiting, within about 80 Mpc
  const pool: number[] = [];
  const gf = u.cat.f32;
  for (let i = 0; i < u.cat.count; i++) {
    const k = i * 7;
    if (gf[k + 3] > 12_000 && Math.hypot(gf[k], gf[k + 1], gf[k + 2]) < 80e6 && !named.includes(i)) pool.push(i);
  }
  const others: number[] = [];
  while (others.length < 260 && pool.length) others.push(pool.splice(Math.floor(r.next() * pool.length), 1)[0]);

  // Stars inside a galaxy, taken from the same generated cells the engine draws when you
  // fly there (same cell ids, so the same keys), and registered so notes can point at them.
  const proc = new ProcStars();
  const cells = new Map<string, Cell>();
  const starsIn = (g: Galaxy, want: number, spread: number) => {
    const out: string[] = [];
    for (let tries = 0; out.length < want && tries < want * 8; tries++) {
      const a = r.next() * Math.PI * 2, rad = g.radius * spread * Math.sqrt(r.next());
      const p = g.center.clone().addScaledVector(g.u, Math.cos(a) * rad).addScaledVector(g.v, Math.sin(a) * rad);
      const S = 40, c: [number, number, number] = [Math.floor(p.x / S), Math.floor(p.y / S), Math.floor(p.z / S)];
      const id = `1:${c[0]}:${c[1]}:${c[2]}`;
      let cell = cells.get(id);
      if (!cell) { cell = proc.build(id, 1, c, [g]); cells.set(id, cell); }
      if (!cell.count) continue;
      const i = Math.floor(r.next() * cell.count);
      const key = procKey(cell, i);
      if (out.includes(key)) continue;
      const pos = new THREE.Vector3(cell.local[i * 3], cell.local[i * 3 + 1], cell.local[i * 3 + 2]).add(cell.origin);
      u.generatedStar(key, pos, cell.absMag[i], cell.ci[i], cell.galaxy);
      out.push(key);
    }
    return out;
  };
  // each galaxy gets its own handful of busy stars; the famous neighbours get more
  const away: { key: string; stars: string[]; w: number }[] = [];
  for (const i of named) {
    const g = u.galaxyFor(`r:${i}`)!;
    away.push({ key: `r:${i}`, stars: starsIn(g, 14, 0.5), w: 4 });
  }
  for (const i of others) {
    const g = u.galaxyFor(`r:${i}`)!;
    away.push({ key: `r:${i}`, stars: starsIn(g, 3 + Math.floor(r.next() * 6), 0.45), w: 1 });
  }
  const awayStars = away.filter((g) => g.stars.length);
  // the far side of our own galaxy, beyond the real catalogue
  const mwFar = starsIn(u.milkyWay, 60, 0.8);
  const sun = `h:${u.stars.sol}`;
  // which galaxy a place belongs to, so replies and links mostly stay close to home
  const groupOf = new Map<string, number>();
  awayStars.forEach((g, gi) => { groupOf.set(g.key, gi); for (const s of g.stars) groupOf.set(s, gi); });
  const place = () => {
    const x = r.next();
    // about a third in the Milky Way, the rest out in other galaxies
    if (x < 0.12) return famous[Math.min(famous.length - 1, Math.floor(Math.pow(r.next(), 1.8) * famous.length))];
    if (x < 0.2) return pick(nearStars);
    if (x < 0.24) return pick(farStars);
    if (x < 0.32 && mwFar.length) return pick(mwFar);
    if (x < 0.95 && awayStars.length) {
      const g = weighted(awayStars, (g) => g.w);
      // a few stars in each galaxy are busy, the rest quieter
      return g.stars[Math.floor(Math.pow(r.next(), 1.6) * g.stars.length)];
    }
    if (x < 0.98) return pick(away).key;
    return r.next() < 0.6 ? sun : 'mw';
  };

  const fill = (t: string, a: (typeof authors)[number], placeKey: string) =>
    t.replace(/\{(\w+)\}/g, (_, k: string) => {
      switch (k) {
        case 'fname': return pick(a.region.first);
        case 'lname': return pick(a.region.last);
        case 'city': return a.place || pick(a.region.cities);
        case 'mycity': return a.place || pick(a.region.cities);
        case 'city2': return pick(pick(REGIONS).cities);
        case 'n': return String(Math.floor(r.range(2, 22)));
        case 'days': return String(Math.floor(r.range(30, 400)));
        case 'hours': return String(Math.floor(r.range(3, 13)));
        case 'age': return String(Math.floor(r.range(24, 88)));
        case 'age2': return String(Math.floor(r.range(39, 52)));
        case 'year': return String(Math.floor(r.range(2028, 2041)));
        case 'place': return u.body(placeKey)?.name ?? 'here';
        default: return SLOTS[k] ? pick(SLOTS[k]) : k;
      }
    });

  const notes: Note[] = [];
  const roots: { note: Note; purpose: Purpose | 'local'; q?: (typeof QUESTIONS)[number]; a: (typeof authors)[number] }[] = [];
  const author = () => {
    const x = r.next() * cum[cum.length - 1];
    let lo = 0, hi = cum.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < x) lo = m + 1; else hi = m; }
    return authors[lo];
  };
  let id = 0;
  const ROOT_COUNT = 14_400;
  for (let k = 0; k < ROOT_COUNT; k++) {
    const a = author();
    // more notes in the evening, wherever people are; spread over two weeks
    let ago = r.next() * DAYS * DAY;
    if (r.next() < 0.3) ago = 3 * 60_000 + r.next() * DAY; // a busier last day
    const star = place();
    let text: string, purpose: Purpose | 'local', q: (typeof QUESTIONS)[number] | undefined;
    if (a.local && r.next() < 0.7) {
      purpose = 'local';
      text = fill(pick(LOCAL[a.region.lang as Exclude<Lang, 'en'>].roots), a, star);
    } else {
      purpose = weighted(Object.keys(WEIGHTS) as Purpose[], (p) => WEIGHTS[p]);
      if (purpose === 'question') { q = pick(QUESTIONS); text = q.q; }
      else text = fill(pick(ROOTS[purpose]), a, star);
    }
    const note: Note = { id: `nx${id++}`, star, author: a, text, at: now - ago };
    // some notes about the future are sealed until a date their author chose
    if ((purpose === 'future' || purpose === 'wish' || purpose === 'milestone') && r.next() < 0.3) {
      const days = pick([7, 7, 10, 14, 30, 30, 90, 180, 365, 365, 730]);
      note.opensAt = note.at + days * DAY;
    }
    notes.push(note);
    roots.push({ note, purpose, q, a });
  }

  // replies: some notes draw a few, sad and big news ones more often
  const replyChance: Partial<Record<Purpose | 'local', number>> = { memorial: 0.6, pet: 0.5, milestone: 0.55, anxiety: 0.55, heartbreak: 0.5, question: 0.85, night: 0.35, recovery: 0.6 };
  for (const root of roots) {
    if (root.note.opensAt) continue; // sealed notes could not be answered before they opened
    if (r.next() > (replyChance[root.purpose] ?? 0.25)) continue;
    const count = root.q ? 2 + Math.floor(r.next() * 4) : 1 + Math.floor(Math.pow(r.next(), 2) * 4);
    let last = root.note;
    for (let j = 0; j < count; j++) {
      const at = last.at + 5 * 60_000 - Math.log(Math.max(1e-6, r.next())) * 4 * 3600_000;
      if (at >= now - 2 * 60_000) break;
      const b = author();
      if (b.id === root.a.id) continue;
      let text: string;
      if (root.q) text = fill(pick(root.q.a), b, root.note.star);
      else if (root.purpose === 'local') {
        const loc = LOCAL[root.a.region.lang as Exclude<Lang, 'en'>];
        text = fill(b.region.lang === root.a.region.lang || r.next() < 0.5 ? pick(loc.replies) : pick(REPLIES.generic), b, root.note.star);
      } else text = fill(pick(REPLIES[root.purpose as Purpose] ?? REPLIES.generic), b, root.note.star);
      // now and then a reply is left on a place of its own, joined by a line
      // r.next() kept so the rest of the sample sky stays the same
      r.next();
      const reply: Note = { id: `nx${id++}`, star: root.note.star, place: root.note.place, author: b, text, at, parent: root.note.id };
      notes.push(reply);
      last = reply;
    }
    // the author comes back to say thanks, or with news
    if (last !== root.note && r.next() < 0.35) {
      const at = last.at + r.range(0.5, 10) * 3600_000;
      if (at < now - 60_000) {
        let text = root.purpose === 'anxiety' && r.next() < 0.6 ? pick(UPDATES) : pick(FOLLOW_UPS);
        // often they answer the last person by name, which tags them
        if (r.next() < 0.4) text = `@${last.author.handle} ${text}`;
        notes.push({ id: `nx${id++}`, star: root.note.star, author: root.a, text, at, parent: root.note.id });
      }
    }
  }

  // links: "these belong together", between notes left for the same kind of reason,
  // mostly within the same galaxy
  const byPurpose = new Map<string, Note[]>();
  const region = (key: string) => groupOf.get(key) ?? -1;
  for (const root of roots) {
    for (const k of [root.purpose, `${root.purpose}@${region(root.note.star)}`]) {
      const l = byPurpose.get(k) ?? []; l.push(root.note); byPurpose.set(k, l);
    }
  }
  const addLink = (from: Note, to: Note) => {
    if (from === to || from.parent || to.parent || from.links?.includes(to.id) || to.links?.includes(from.id)) return;
    from.links = [...(from.links ?? []), to.id];
  };
  // a few pairs: one note pointing at another
  for (const root of roots) {
    if (r.next() > 0.008) continue;
    const local = byPurpose.get(`${root.purpose}@${region(root.note.star)}`)!;
    const pool = r.next() < 0.5 && local.length > 1 ? local : byPurpose.get(root.purpose)!;
    const other = pick(pool);
    if (other === root.note || other.star === root.note.star || other.at > root.note.at || other.opensAt || root.note.opensAt) continue;
    addLink(root.note, other);
  }
  // Trails: several notes left for the same reason, each linked to an earlier one, so you
  // can follow them as a journey. Now and then a note links back to an earlier stop
  // instead of the last, and the trail forks there.
  for (let t = 0; t < 70; t++) {
    const seed = pick(roots);
    if (seed.note.opensAt) continue;
    const local = byPurpose.get(`${seed.purpose}@${region(seed.note.star)}`)!;
    const all = byPurpose.get(seed.purpose)!;
    const len = 3 + Math.floor(Math.pow(r.next(), 1.4) * 7);
    const chosen: Note[] = [seed.note];
    for (let tries = 0; chosen.length < len && tries < len * 8; tries++) {
      const n = pick(r.next() < 0.65 && local.length > 4 ? local : all);
      if (n.opensAt || chosen.some((c) => c === n || c.star === n.star)) continue;
      chosen.push(n);
    }
    const chain = chosen.sort((a, b) => a.at - b.at);
    for (let i = 1; i < chain.length; i++) {
      const to = i > 1 && r.next() < 0.3 ? chain[Math.floor(r.next() * (i - 1))] : chain[i - 1];
      addLink(chain[i], to);
    }
  }

  const placesUsed = [...new Set(notes.map((n) => n.star))];
  return { authors: authors.map(({ region: _r, local: _l, ...p }) => p), notes, places: placesUsed };
}

/** A new note from someone, now: keeps the sky moving while you watch. */
export function liveNote(sky: MockSky, existing: Note[]): Note {
  const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
  const a = pick(sky.authors);
  // strangers answer notes in the open sky only: never a station's board, never a letter
  const recent = existing.filter((n) => !n.parent && !n.to && !n.star.startsWith('st:') && Date.now() - n.at < 6 * 3600_000 && n.author.id !== a.id);
  const id = `nl${Date.now().toString(36)}`;
  if (recent.length && Math.random() < 0.3) {
    const to = pick(recent);
    return { id, star: to.star, author: a, text: pick(REPLIES.generic).replace('{mycity}', a.place || 'here'), at: Date.now(), parent: to.id };
  }
  const purposes = Object.keys(ROOTS) as Exclude<Purpose, 'question'>[];
  const t = pick(ROOTS[pick(purposes)]);
  const text = t.replace(/\{(\w+)\}/g, (_, k: string) => {
    if (k === 'city' || k === 'mycity') return a.place || 'here';
    if (k === 'city2') return pick(pick(REGIONS).cities);
    if (k === 'fname') return pick(pick(REGIONS).first);
    if (k === 'lname') return pick(pick(REGIONS).last);
    if (k === 'place') return 'here';
    if (['n', 'days', 'hours', 'age', 'age2', 'year'].includes(k)) {
      const [lo, hi] = ({ n: [2, 22], days: [30, 400], hours: [3, 13], age: [24, 88], age2: [39, 52], year: [2028, 2041] } as Record<string, [number, number]>)[k];
      return String(Math.floor(lo + Math.random() * (hi - lo)));
    }
    return SLOTS[k] ? pick(SLOTS[k]) : k;
  });
  return { id, star: pick(sky.places), author: a, text, at: Date.now() };
}
