// The old Drive folder these cards pointed at is no longer publicly readable
// (it returns 404). Keep the cards useful without pretending each one has its
// own downloadable file: every item now goes to the reviewed public archive.
export const ARCHIVE_HREF = '/archive';

export interface MeetingReview {
  id: string;
  date: string;
  title: string;
  location: string;
  summary: string;
  keyPoints: string[];
  actionItems: string[];
}

export const MEETING_REVIEWS: MeetingReview[] = [
  {
    id: 'oct-2026',
    date: 'October 19, 2026',
    title: 'General Chapter Meeting: Final Election Push & Ballot Strategy',
    location: 'Fair Oaks Public Library & Zoom Hybrid',
    summary:
      'Chapter members and guests convened to finalize the November general election mobilization plan, review local Sacramento County ballot measures, and coordinate poll observer coverage.',
    keyPoints: [
      'Reviewed nonpartisan analysis on local school bonds and county governance measures.',
      'Resistance Choir confirmed performance schedule at the October 24 Get-Out-The-Vote rally.',
      'Postcard committee surpassed their 5,000 voter outreach milestone across swing legislative districts.',
    ],
    actionItems: [
      'Sign up for Sacramento County Vote Center observer shifts.',
      'Pick up printed canvassing packets and door-hangers from the literature table.',
      'Submit nominations for the 2027 chapter steering committee.',
    ],
  },
  {
    id: 'sep-2026',
    date: 'September 21, 2026',
    title: 'Fall Mobilization & Candidate Forum Debrief',
    location: 'Carmichael Park Community Clubhouse',
    summary:
      'In-depth debrief of the Sacramento regional candidate debates, outreach to newly registered young voters in San Juan Unified School District, and organizing mutual aid initiatives.',
    keyPoints: [
      'Presentation by NorCal Resist coalition partners on immigrant rights and legal defense hotlines.',
      'Analysis of state legislative session outcomes signed by Governor Newsom.',
      'Voter registration table recap from the Carmichael Park Farmers Market.',
    ],
    actionItems: [
      'Distribute candidate question matrices to local neighborhood associations.',
      'Help transport senior chapter members to early voting centers starting October 26.',
    ],
  },
  {
    id: 'aug-2026',
    date: 'August 17, 2026',
    title: 'Summer Town Hall & Legislative Advocacy Review',
    location: 'Fair Oaks Public Library',
    summary:
      'Mid-summer review focused on federal democracy defense, congressional accountability call-ins via 5 Calls, and planning the fall canvassing calendar.',
    keyPoints: [
      'Coordinated with Indivisible Yolo and Sacramento chapters for joint rally logistics.',
      'Launched the revised chapter digital guide and Sacramento representative finder.',
    ],
    actionItems: [
      'Weekly phone bank shifts Tuesdays at 6:00 PM.',
      'Join choir practice Thursday evenings at Carmichael Park.',
    ],
  },
];

export interface PrintableHandout {
  id: string;
  title: string;
  category: 'Flyer' | 'Script' | 'Agenda' | 'Songbook';
  description: string;
  pages: string;
  format: string;
  iconName: 'file' | 'phone' | 'users' | 'music';
}

export const PRINTABLE_HANDOUTS: PrintableHandout[] = [
  {
    id: 'meeting-agenda-oct-2026',
    title: 'Chapter Meeting Agenda & Action Checklist',
    category: 'Agenda',
    description:
      'Full monthly meeting agenda, steering committee updates, upcoming action calendar, and key contact details.',
    pages: '2 Pages',
    format: 'PDF',
    iconName: 'file',
  },
  {
    id: 'phone-action-script',
    title: 'Civic Action Phone Script: Defending California Democracy',
    category: 'Script',
    description:
      'Concise representative calling script for federal and state bills, tailored for 5 Calls and direct congressional office outreach.',
    pages: '1 Page',
    format: 'PDF',
    iconName: 'phone',
  },
  {
    id: 'voter-canvass-flyer',
    title: 'Fair Oaks & Carmichael Voter Registration Walk Flyer',
    category: 'Flyer',
    description:
      'Double-sided half-page handout highlighting registration deadlines, Vote Center locations, and BallotTrax tracking.',
    pages: '2 Pages',
    format: 'PDF',
    iconName: 'users',
  },
  {
    id: 'choir-songbook-extract',
    title: 'Carmichael Resistance Choir Songbook & Chants',
    category: 'Songbook',
    description:
      'Curated sheet music excerpts, protest choruses, and call-and-response lyrics for community rallies and street actions.',
    pages: '4 Pages',
    format: 'PDF',
    iconName: 'music',
  },
];
