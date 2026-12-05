/**
 * Golden source-report corpus captured from the live archive (20 published
 * rows, 2026-12-03) plus representative edge rows. Expected values were
 * produced by the pre-consolidation implementation at b72ff0fe; the
 * consolidation must render every field identically while still withholding
 * contacts everywhere.
 *
 * Archive ids: cdf2d145 (Vista exact), 9251317e (Elk Grove street), 9291ca10
 * (Bridgeport exact), 88bb1a31 (Compton street + phone), 10570c64 (Santa Ana
 * street), ca5ae785 (Chicago city), 34fec88e (LA excerpt + phone), 24a75087
 * (Austin intersection). Phone values in the copied samples are replaced with
 * the test number range; the remaining ids add injury prose, contact-bearing
 * city/title/source name, and no-place cases.
 */

export type GoldenSourceReport = {
  id: string;
  city: string | null;
  state_code: string | null;
  title: string;
  source_title: string;
  source_name: string;
  text_content: string;
  kind: string;
  extraction_method: string;
  source_url: string;
  refined_text?: string | null;
};

export type GoldenBody = {
  kind: 'digest' | 'source';
  label: string;
  note: string;
  text: string;
};

export type GoldenCase = {
  id: string;
  input: GoldenSourceReport;
  location: {
    precision: 'exact' | 'street' | 'approximate' | 'unstated';
    exact: string | null;
    approximate: string | null;
  };
  place: string;
  displayTitle: string;
  cityTitle: string;
  body: GoldenBody | null;
  sourceName: string;
  sourceUrl?: string;
};

export const GOLDEN_CASES: GoldenCase[] = [
  {
    id: 'cdf2d145-340e-476e-be21-65c63c273ae2',
    input: {
      id: 'cdf2d145-340e-476e-be21-65c63c273ae2',
      city: 'Vista',
      state_code: 'CA',
      title: 'Source report: 325 S Melrose Dr Vista CA 92081',
      source_title: 'Source report: 325 S Melrose Dr Vista CA 92081',
      source_name: 'Stop ICE Alerts Network',
      text_content:
        '9pm there are 5 ice agents at vista detention facility waiting to take somebody who is being released',
      kind: 'detention',
      extraction_method: 'feed',
      source_url: 'https://www.stopice.net/?alert=1796275818018',
      refined_text: null,
    },
    location: {
      precision: 'exact',
      exact: '325 S Melrose Dr',
      approximate: 'Vista, CA',
    },
    place: 'Vista, CA',
    displayTitle: 'Source report · Detention in Vista, CA',
    cityTitle: 'Source report · Detention in Vista, CA',
    body: {
      kind: 'source',
      label: 'Source summary',
      note: 'Source summary published by Stop ICE Alerts Network. The incident location is shown as published by the source; phone numbers and email addresses are withheld. Business names may remain as published. It is not independently verified. Open the original for exact wording.',
      text: '9pm there are 5 ice agents at vista detention facility waiting to take somebody who is being released',
    },
    sourceName: 'Stop ICE Alerts Network',
  },
  {
    id: '9251317e-6472-4d2a-a563-3e6d4398eea3',
    input: {
      id: '9251317e-6472-4d2a-a563-3e6d4398eea3',
      city: 'Elk Grove',
      state_code: 'CA',
      title: 'Source report: Calvin rd amd Grove Florin Rd Elk Grove CA 95624',
      source_title: 'Source report: Calvin rd amd Grove Florin Rd Elk Grove CA 95624',
      source_name: 'Stop ICE Alerts Network',
      text_content:
        '12/1 taco vendors had to run and abandon their business when ice showed up yesterday evening luckily nobody was taken, they were able to return later and gather their supplies and leave',
      kind: 'enforcement',
      extraction_method: 'feed',
      source_url: 'https://www.stopice.net/?alert=1796271311186',
      refined_text: null,
    },
    location: {
      precision: 'street',
      exact: 'Calvin rd',
      approximate: 'Elk Grove, CA',
    },
    place: 'Elk Grove, CA',
    displayTitle: 'Source report · Enforcement in Elk Grove, CA',
    cityTitle: 'Source report · Enforcement in Elk Grove, CA',
    body: {
      kind: 'source',
      label: 'Source summary',
      note: 'Source summary published by Stop ICE Alerts Network. The incident location is shown as published by the source; phone numbers and email addresses are withheld. Business names may remain as published. It is not independently verified. Open the original for exact wording.',
      text: '12/1 taco vendors had to run and abandon their business when ice showed up yesterday evening luckily nobody was taken, they were able to return later and gather their supplies and leave',
    },
    sourceName: 'Stop ICE Alerts Network',
  },
  {
    id: '9291ca10-a85b-4447-9036-5598fb7d8137',
    input: {
      id: '9291ca10-a85b-4447-9036-5598fb7d8137',
      city: 'Bridgeport',
      state_code: 'CT',
      title: 'Source report: 232 Golden Hill St Bridgeport CT 06604',
      source_title: 'Source report: 232 Golden Hill St Bridgeport CT 06604',
      source_name: 'Stop ICE Alerts Network',
      text_content:
        'ice agents smashed a car window and abducted an adult male and a minor from the city hall visitor parking lot at approximately 11:05 am abductees were handled very aggressively and removed in separate vehicles several minutes later they pursued another man on foot who we believe escaped ice has again been observed and recorded operating out of a city owned police department parking lot antifreezeapp',
      kind: 'enforcement',
      extraction_method: 'feed',
      source_url: 'https://www.stopice.net/?alert=a219463320269047',
      refined_text: null,
    },
    location: {
      precision: 'exact',
      exact: '232 Golden Hill St',
      approximate: 'Bridgeport, CT',
    },
    place: 'Bridgeport, CT',
    displayTitle: 'Source report · Enforcement in Bridgeport, CT',
    cityTitle: 'Source report · Enforcement in Bridgeport, CT',
    body: {
      kind: 'source',
      label: 'Source summary',
      note: 'Source summary published by Stop ICE Alerts Network. The incident location is shown as published by the source; phone numbers and email addresses are withheld. Business names may remain as published. It is not independently verified. Open the original for exact wording.',
      text: 'ice agents smashed a car window and abducted an adult male and a minor from the city hall visitor parking lot at approximately 11:05 am abductees were handled very aggressively and removed in separate vehicles several minutes later they pursued another man on foot who we believe escaped ice has again been observed and recorded operating out of a city owned police department parking lot antifreezeapp',
    },
    sourceName: 'Stop ICE Alerts Network',
  },
  {
    id: '88bb1a31-7d07-4b45-8706-5b171fc5a93b',
    input: {
      id: '88bb1a31-7d07-4b45-8706-5b171fc5a93b',
      city: 'Compton',
      state_code: 'CA',
      title: 'Source report: 598500 W Cedar St Compton CA 90220',
      source_title: 'Source report: 598500 W Cedar St Compton CA 90220',
      source_name: 'Stop ICE Alerts Network',
      text_content:
        'community backup requested confirmed ice vehicles black suv parked next to an elementary school 3 confirmed bolos blue ford expedition plate 8zth980 gray ford taurus plate 8asg256 blue dodge charger plate 7raj718 kick them out call 9165551212 to report additional activity',
      kind: 'enforcement',
      extraction_method: 'feed',
      source_url: 'https://www.stopice.net/?alert=1796263434322',
      refined_text: null,
    },
    location: {
      precision: 'street',
      exact: 'W Cedar St',
      approximate: 'Compton, CA',
    },
    place: 'Compton, CA',
    displayTitle: 'Source report · Enforcement in Compton, CA',
    cityTitle: 'Source report · Enforcement in Compton, CA',
    body: {
      kind: 'source',
      label: 'Source summary',
      note: 'Source summary published by Stop ICE Alerts Network. The incident location is shown as published by the source; phone numbers and email addresses are withheld. Business names may remain as published. It is not independently verified. Open the original for exact wording.',
      text: 'community backup requested confirmed ice vehicles black suv parked next to an elementary school 3 confirmed bolos blue ford expedition plate 8zth980 gray ford taurus plate 8asg256 blue dodge charger plate 7raj718 kick them out call [phone number withheld] to report additional activity',
    },
    sourceName: 'Stop ICE Alerts Network',
  },
  {
    id: '10570c64-b09d-47e1-a106-e109e57d0d48',
    input: {
      id: '10570c64-b09d-47e1-a106-e109e57d0d48',
      city: 'Santa Ana',
      state_code: 'CA',
      title: 'Source report: North Baker Street Santa Ana CA 92703',
      source_title: 'Source report: North Baker Street Santa Ana CA 92703',
      source_name: 'Stop ICE Alerts Network',
      text_content: 'they walked in a back of a house',
      kind: 'other',
      extraction_method: 'feed',
      source_url: 'https://www.stopice.net/?alert=1796254510297',
      refined_text: null,
    },
    location: {
      precision: 'street',
      exact: 'North Baker Street',
      approximate: 'Santa Ana, CA',
    },
    place: 'Santa Ana, CA',
    displayTitle: 'Source report · Other in Santa Ana, CA',
    cityTitle: 'Source report · Other in Santa Ana, CA',
    body: {
      kind: 'source',
      label: 'Source summary',
      note: 'Source summary published by Stop ICE Alerts Network. The incident location is shown as published by the source; phone numbers and email addresses are withheld. Business names may remain as published. It is not independently verified. Open the original for exact wording.',
      text: 'they walked in a back of a house',
    },
    sourceName: 'Stop ICE Alerts Network',
  },
  {
    id: 'ca5ae785-31e1-4571-9165-92d73c68287e',
    input: {
      id: 'ca5ae785-31e1-4571-9165-92d73c68287e',
      city: 'Chicago',
      state_code: 'IL',
      title: 'Source report: Chicago IL',
      source_title: 'Source report: Chicago IL',
      source_name: 'Stop ICE Alerts Network',
      text_content: 'ice helicopter contracted us helicopter inc flying all over chicago',
      kind: 'enforcement',
      extraction_method: 'feed',
      source_url: 'https://www.stopice.net/?alert=1796253172332',
      refined_text: null,
    },
    location: {
      precision: 'approximate',
      exact: null,
      approximate: 'Chicago, IL',
    },
    place: 'Chicago, IL',
    displayTitle: 'Source report · Enforcement in Chicago, IL',
    cityTitle: 'Source report · Enforcement in Chicago, IL',
    body: {
      kind: 'source',
      label: 'Source summary',
      note: 'Source summary published by Stop ICE Alerts Network. The incident location is shown as published by the source; phone numbers and email addresses are withheld. Business names may remain as published. It is not independently verified. Open the original for exact wording.',
      text: 'ice helicopter contracted us helicopter inc flying all over chicago',
    },
    sourceName: 'Stop ICE Alerts Network',
  },
  {
    id: '34fec88e-ff8a-4033-acdb-1c35957ab4e8',
    input: {
      id: '34fec88e-ff8a-4033-acdb-1c35957ab4e8',
      city: 'Los Angeles',
      state_code: 'CA',
      title: 'Source report: 700 E Cesar E Chavez Ave Los Angeles CA',
      source_title: 'Source report: 700 E Cesar E Chavez Ave Los Angeles CA',
      source_name: 'Stop ICE Alerts Network',
      text_content:
        'around 8:45 am, ice agents reportedly detained the driver of this vehicle, leaving the car abandoned in the burger king parking lot if anyone recognizes this vehicle or knows the owner, please help spread the word so someone can come retrieve it lets look out for one another our community needs to stay connected and support each other espaol alrededor de las 8:45 am, agentes de ice presuntamente detuvieron al conductor de este vehculo, dejndolo abandonado en el estacionamiento de burger king si alguien reconoce este vehculo o conoce a su propietario, por favor aydennos a compartir esta informacin para que alguien pueda venir a recogerlo cuidmonos entre todos mantengmonos unidos y apoymonos como comunidad sharing is caring / compartir tambin es ayudar also here is unin del barrio number: 916 5551212 azulthevoice',
      kind: 'enforcement',
      extraction_method: 'feed',
      source_url: 'https://www.stopice.net/?alert=1796252649264',
      refined_text: null,
    },
    location: {
      precision: 'exact',
      exact: '700 E Cesar E Chavez Ave',
      approximate: 'Los Angeles, CA',
    },
    place: 'Los Angeles, CA',
    displayTitle: 'Source report · Enforcement in Los Angeles, CA',
    cityTitle: 'Source report · Enforcement in Los Angeles, CA',
    body: {
      kind: 'source',
      label: 'Source excerpt',
      note: 'Excerpt from the source summary published by Stop ICE Alerts Network. The incident location is shown as published by the source; phone numbers and email addresses are withheld. Business names may remain as published. It is not independently verified. Open the original for the full account.',
      text: 'around 8:45 am, ice agents reportedly detained the driver of this vehicle, leaving the car abandoned in the burger king parking lot if anyone recognizes this vehicle or knows the owner, please help spread the word so someone can come retrieve it lets look out for one another our community needs to stay connected and support each other espaol alrededor de las 8:45 am, agentes de ice presuntamente detuvieron al conductor de este vehculo, dejndolo abandonado en el estacionamiento de burger king si alguien reconoce este vehculo o conoce a su propietario, por favor aydennos a compartir esta…',
    },
    sourceName: 'Stop ICE Alerts Network',
  },
  {
    id: '24a75087-c976-4968-81b1-be970bcb95e9',
    input: {
      id: '24a75087-c976-4968-81b1-be970bcb95e9',
      city: 'Austin',
      state_code: 'TX',
      title: 'Source report: E Cesar Chavez St and S I35 Frontage Rd Austin TX 78701',
      source_title: 'Source report: E Cesar Chavez St and S I35 Frontage Rd Austin TX 78701',
      source_name: 'Stop ICE Alerts Network',
      text_content:
        'ice kidnapped a driver on the freeway after chasing him on foot just after a turn almost causing other vehicles to crash',
      kind: 'enforcement',
      extraction_method: 'feed',
      source_url: 'https://www.stopice.net/?alert=1796252169256',
      refined_text: null,
    },
    location: {
      precision: 'exact',
      exact: 'E Cesar Chavez St and S I35 Frontage Rd',
      approximate: 'Austin, TX',
    },
    place: 'Austin, TX',
    displayTitle: 'Source report · Enforcement in Austin, TX',
    cityTitle: 'Source report · Enforcement in Austin, TX',
    body: {
      kind: 'source',
      label: 'Source summary',
      note: 'Source summary published by Stop ICE Alerts Network. The incident location is shown as published by the source; phone numbers and email addresses are withheld. Business names may remain as published. It is not independently verified. Open the original for exact wording.',
      text: 'ice kidnapped a driver on the freeway after chasing him on foot just after a turn almost causing other vehicles to crash',
    },
    sourceName: 'Stop ICE Alerts Network',
  },
  {
    id: 'golden-injury',
    input: {
      id: 'golden-injury',
      kind: 'enforcement',
      city: 'Vista',
      state_code: 'CA',
      title: 'ICE activity report',
      source_title: 'ICE activity report',
      source_name: 'Vista News',
      text_content: '3 injured near Main Street. Call 916–555–1212 or email tipline@example.org.',
      extraction_method: 'feed',
      source_url: 'https://www.stopice.net/?alert=golden-injury',
    },
    location: {
      precision: 'street',
      exact: 'Main Street',
      approximate: 'Vista, CA',
    },
    place: 'Vista, CA',
    displayTitle: 'ICE activity report',
    cityTitle: 'ICE activity report',
    body: {
      kind: 'source',
      label: 'Source summary',
      note: 'Source summary published by Vista News. The incident location is shown as published by the source; phone numbers and email addresses are withheld. Business names may remain as published. It is not independently verified. Open the original for exact wording.',
      text: '3 injured near Main Street. Call [phone number withheld] or email [email withheld].',
    },
    sourceName: 'Vista News',
  },
  {
    id: 'golden-city-contact',
    input: {
      id: 'golden-city-contact',
      kind: 'other',
      city: 'Vista — 916‑555‑1212 or tipline@example.org',
      state_code: 'CA',
      title: 'Source report: unknown location',
      source_title: 'Source report: unknown location',
      source_name: 'Vista News',
      text_content: 'ICE agents were seen nearby.',
      extraction_method: 'feed',
      source_url: 'https://www.stopice.net/?alert=golden-city',
    },
    location: {
      precision: 'approximate',
      exact: null,
      approximate: 'Vista — [phone number withheld] or [email withheld], CA',
    },
    place: 'Vista — [phone number withheld] or [email withheld], CA',
    displayTitle:
      'Source report · Other in Vista — [phone number withheld] or [email withheld], CA',
    cityTitle: 'Source report · Other in Vista — [phone number withheld] or [email withheld], CA',
    body: {
      kind: 'source',
      label: 'Source summary',
      note: 'Source summary published by Vista News. The incident location is shown as published by the source; phone numbers and email addresses are withheld. Business names may remain as published. It is not independently verified. Open the original for exact wording.',
      text: 'ICE agents were seen nearby.',
    },
    sourceName: 'Vista News',
  },
  {
    id: 'golden-title-contact',
    input: {
      id: 'golden-title-contact',
      kind: 'enforcement',
      city: 'Vista',
      state_code: 'CA',
      title: 'ICE operation — call 916—555—1212',
      source_title: 'ICE operation — call 916—555—1212',
      source_name: 'Vista News',
      text_content: 'ICE agents were seen at 123 Main St, Vista, CA.',
      extraction_method: 'feed',
      source_url: 'https://www.stopice.net/?alert=golden-title',
    },
    location: {
      precision: 'exact',
      exact: '123 Main St',
      approximate: 'Vista, CA',
    },
    place: 'Vista, CA',
    displayTitle: 'ICE operation — call [phone number withheld]',
    cityTitle: 'ICE operation — call [phone number withheld]',
    body: {
      kind: 'source',
      label: 'Source summary',
      note: 'Source summary published by Vista News. The incident location is shown as published by the source; phone numbers and email addresses are withheld. Business names may remain as published. It is not independently verified. Open the original for exact wording.',
      text: 'ICE agents were seen at 123 Main St, Vista, CA.',
    },
    sourceName: 'Vista News',
  },
  {
    id: 'golden-source-name',
    input: {
      id: 'golden-source-name',
      kind: 'enforcement',
      city: 'Vista',
      state_code: 'CA',
      title: 'Vista enforcement report',
      source_title: 'Vista enforcement report',
      source_name: 'News desk 916‑555‑1212 tipline@example.org',
      text_content: 'ICE agents were seen at 123 Main St, Vista, CA.',
      extraction_method: 'feed',
      source_url:
        'https://www.stopice.net/?alert=golden-source&note=clean&note=tipline@example.org',
    },
    location: {
      precision: 'exact',
      exact: '123 Main St',
      approximate: 'Vista, CA',
    },
    place: 'Vista, CA',
    displayTitle: 'Vista enforcement report',
    cityTitle: 'Vista enforcement report',
    body: {
      kind: 'source',
      label: 'Source summary',
      note: 'Source summary published by News desk [phone number withheld] [email withheld]. The incident location is shown as published by the source; phone numbers and email addresses are withheld. Business names may remain as published. It is not independently verified. Open the original for exact wording.',
      text: 'ICE agents were seen at 123 Main St, Vista, CA.',
    },
    sourceName: 'News desk [phone number withheld] [email withheld]',
    sourceUrl: 'https://www.stopice.net/?alert=golden-source',
  },
  {
    id: 'golden-unstated',
    input: {
      id: 'golden-unstated',
      kind: 'other',
      city: null,
      state_code: null,
      title: 'ICE agents were seen nearby.',
      source_title: 'ICE agents were seen nearby.',
      source_name: 'Vista News',
      text_content: 'No address was published.',
      extraction_method: 'feed',
      source_url: 'https://www.stopice.net/?alert=golden-unstated',
    },
    location: {
      precision: 'unstated',
      exact: null,
      approximate: null,
    },
    place: 'Location not stated',
    displayTitle: 'ICE agents were seen nearby.',
    cityTitle: 'ICE agents were seen nearby.',
    body: {
      kind: 'source',
      label: 'Source summary',
      note: 'Source summary published by Vista News. The incident location is shown as published by the source; phone numbers and email addresses are withheld. Business names may remain as published. It is not independently verified. Open the original for exact wording.',
      text: 'No address was published.',
    },
    sourceName: 'Vista News',
  },
];
