/** First and last names for the seeded accounts, by the part of the email before the @. */
const NAMED_ACCOUNTS: Record<string, [string, string]> = {
  platformadmin: ['Pat', 'Admin'],
  studentviewer: ['Sasha', 'Viewer'],
  teacherviewer: ['Terry', 'Viewer'],
  dakota: ['Dakota', 'Reyes'],
  rivera: ['Maria', 'Rivera'],
  chen: ['Wei', 'Chen'],
  okafor: ['Chidi', 'Okafor'],
  newteacher: ['Noel', 'Newman'],
  student: ['Sydney', 'Student'],
  ta: ['Toni', 'Assistant'],
  alice: ['Alice', 'Anderson'],
  ben: ['Ben', 'Brooks'],
  carla: ['Carla', 'Castillo'],
  dev: ['Dev', 'Desai'],
  emma: ['Emma', 'Evans'],
  frank: ['Frank', 'Fischer'],
  grace: ['Grace', 'Green'],
  henry: ['Henry', 'Hughes'],
  isla: ['Isla', 'Ivanova'],
  jack: ['Jack', 'Johnson'],
  kai: ['Kai', 'Kealoha'],
  lena: ['Lena', 'Lindqvist'],
  mason: ['Mason', 'Miller'],
  nora: ['Nora', 'Nguyen'],
  olivia: ['Olivia', 'Ortiz'],
  omar: ['Omar', 'Osman'],
  peter: ['Peter', 'Park'],
  priya: ['Priya', 'Patel'],
  quinn: ['Quinn', 'Quigley'],
  rosa: ['Rosa', 'Romero'],
  sam: ['Sam', 'Silva'],
  tara: ['Tara', 'Thompson'],
  uma: ['Uma', 'Usman'],
  victor: ['Victor', 'Vega'],
  wes: ['Wes', 'Walker'],
  xavier: ['Xavier', 'Xu'],
  yara: ['Yara', 'Yilmaz'],
  zane: ['Zane', 'Zimmerman'],
};

// For the generated studentNNN accounts in the large profile
const FIRST_NAMES = [
  'Avery',
  'Blake',
  'Casey',
  'Drew',
  'Elliot',
  'Finley',
  'Harper',
  'Jordan',
  'Kendall',
  'Logan',
  'Morgan',
  'Parker',
  'Reese',
  'Riley',
  'Skyler',
  'Taylor',
];
const LAST_NAMES = [
  'Adams',
  'Baker',
  'Clark',
  'Davis',
  'Edwards',
  'Foster',
  'Garcia',
  'Hall',
  'Irwin',
  'Jones',
  'King',
  'Lopez',
  'Moore',
  'Nelson',
  'Owens',
  'Price',
  'Reed',
];

/** A seeded account's name; generated accounts get a mix that stays the same run to run. */
export function seedName(email: string): {
  firstName: string;
  lastName: string;
} {
  const handle = email.split('@')[0];
  const named = NAMED_ACCOUNTS[handle];
  if (named) return { firstName: named[0], lastName: named[1] };
  const n = Number(handle.replace(/\D/g, '')) || 0;
  return {
    firstName: FIRST_NAMES[n % FIRST_NAMES.length],
    lastName: LAST_NAMES[n % LAST_NAMES.length],
  };
}
