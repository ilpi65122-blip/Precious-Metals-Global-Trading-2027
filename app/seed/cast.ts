// SYNTHETIC DEMO seed: the cast of the design review, 3.2, plus Bea Admin (assumption, decision-log A20).
// All names and organizations are fictional. No passwords, emails, prices or real data.

export const DEMO_EPOCH = '2027-01-04T00:00:00Z'; // D0 00:00 (synthetic calendar; only "D[n]" is shown)
export const CLOCK_START = '2027-01-04T09:00:00Z'; // D0 09:00

export const organizations = [
  { id: '00000000-0000-4000-8000-00000000000a', letter: 'A', name: 'Ardent Vale Bullion', kind: 'trading' },
  { id: '00000000-0000-4000-8000-00000000000b', letter: 'B', name: 'Quillstone Refining', kind: 'trading' },
  { id: '00000000-0000-4000-8000-00000000000c', letter: 'C', name: 'Velmora Metals', kind: 'trading' },
  { id: '00000000-0000-4000-8000-00000000000d', letter: 'D', name: 'Tessaro Trading', kind: 'trading' },
  { id: '00000000-0000-4000-8000-0000000000ff', letter: 'P', name: 'PMGT Platform', kind: 'platform' },
] as const;

export type PersonaKey = 'ana' | 'ben' | 'bo' | 'bea' | 'cara' | 'dev' | 'priya' | 'rui' | 'rhea';

export const people: Array<{
  key: PersonaKey; userId: string; membershipId: string; name: string; short: string;
  org: 'A' | 'B' | 'C' | 'D' | 'P'; title: string; permissions: string[]; grants: string[];
}> = [
  { key: 'ana', userId: '00000000-0000-4000-8000-000000000101', membershipId: '00000000-0000-4000-8000-000000000201', name: 'Ana Buyer', short: 'Ana', org: 'A', title: 'Buyer', permissions: ['rfq.create'], grants: [] },
  { key: 'ben', userId: '00000000-0000-4000-8000-000000000102', membershipId: '00000000-0000-4000-8000-000000000202', name: 'Ben Seller', short: 'Ben', org: 'B', title: 'Supplier', permissions: ['quote.submit'], grants: [] },
  { key: 'bo', userId: '00000000-0000-4000-8000-000000000103', membershipId: '00000000-0000-4000-8000-000000000203', name: 'Bo Finance', short: 'Bo', org: 'B', title: 'Finance', permissions: [], grants: [] },
  { key: 'bea', userId: '00000000-0000-4000-8000-000000000104', membershipId: '00000000-0000-4000-8000-000000000204', name: 'Bea Admin', short: 'Bea', org: 'B', title: 'Organization admin', permissions: ['members.revoke'], grants: [] },
  { key: 'cara', userId: '00000000-0000-4000-8000-000000000105', membershipId: '00000000-0000-4000-8000-000000000205', name: 'Cara Seller', short: 'Cara', org: 'C', title: 'Supplier', permissions: ['quote.submit'], grants: [] },
  { key: 'dev', userId: '00000000-0000-4000-8000-000000000106', membershipId: '00000000-0000-4000-8000-000000000206', name: 'Dev Outsider', short: 'Dev', org: 'D', title: 'Supplier', permissions: ['quote.submit'], grants: [] },
  { key: 'priya', userId: '00000000-0000-4000-8000-000000000107', membershipId: '00000000-0000-4000-8000-000000000207', name: 'Priya Ops', short: 'Priya', org: 'P', title: 'Operator, Platform team', permissions: [], grants: ['tower.view', 'demo.control', 'jarvis.pause', 'org.status'] },
  { key: 'rui', userId: '00000000-0000-4000-8000-000000000108', membershipId: '00000000-0000-4000-8000-000000000208', name: 'Rui Reviewer', short: 'Rui', org: 'P', title: 'Reviewer, Platform review team', permissions: [], grants: ['review.queue'] },
  { key: 'rhea', userId: '00000000-0000-4000-8000-000000000109', membershipId: '00000000-0000-4000-8000-000000000209', name: 'Rhea Reviewer', short: 'Rhea', org: 'P', title: 'Reviewer, Platform review team', permissions: [], grants: ['review.queue'] },
];

export function orgOf(letter: string) {
  const o = organizations.find((x) => x.letter === letter);
  if (!o) throw new Error(`unknown org ${letter}`);
  return o;
}
