/** What the demo's collection holds: artist, album, and anything special about the copy. */
export interface DemoAlbum {
  artist: string;
  title: string;
  vinyl?: { kind: 'solid' | 'clear' | 'splatter' | 'marble' | 'half'; main: string; second: string };
  /** Owned as this many different pressings. One if missing. */
  pressings?: number;
}

export const DEMO_ALBUMS: DemoAlbum[] = [
  { artist: 'Fleetwood Mac', title: 'Rumours' },
  { artist: 'Pink Floyd', title: 'The Dark Side of the Moon' },
  { artist: 'The Beatles', title: 'Abbey Road' },
  { artist: 'Amy Winehouse', title: 'Back to Black' },
  { artist: 'Arctic Monkeys', title: 'AM' },
  { artist: 'Queen', title: 'A Night at the Opera' },
  { artist: 'Michael Jackson', title: 'Thriller' },
  { artist: 'Oasis', title: 'Definitely Maybe' },
  { artist: 'Taylor Swift', title: '1989', vinyl: { kind: 'clear', main: '#1fb5c9', second: '#f4f1ea' } },
  { artist: 'Led Zeppelin', title: 'Led Zeppelin IV' },
  { artist: 'David Bowie', title: 'The Rise and Fall of Ziggy Stardust and the Spiders From Mars' },
  { artist: 'Radiohead', title: 'OK Computer', pressings: 2, vinyl: { kind: 'splatter', main: '#2b59c3', second: '#f4f1ea' } },
  { artist: 'Harry Styles', title: 'Harry’s House', vinyl: { kind: 'solid', main: '#ffd23f', second: '#f4f1ea' } },
  { artist: 'Prince', title: 'Purple Rain', vinyl: { kind: 'solid', main: '#7b3fbf', second: '#f4f1ea' } },
  { artist: 'The Rolling Stones', title: 'Let It Bleed' },
  { artist: 'Olivia Rodrigo', title: 'SOUR', vinyl: { kind: 'marble', main: '#7b3fbf', second: '#ff7eb6' } },
  { artist: 'Eagles', title: 'Hotel California' },
  { artist: 'The Clash', title: 'London Calling' },
  { artist: 'Daft Punk', title: 'Random Access Memories' },
  { artist: 'Lana Del Rey', title: 'Born to Die' },
  { artist: 'Pink Floyd', title: 'Wish You Were Here' },
  { artist: 'The Beatles', title: 'Sgt. Pepper’s Lonely Hearts Club Band' },
  { artist: 'AC/DC', title: 'Back in Black' },
  { artist: 'Kate Bush', title: 'Hounds of Love' },
  { artist: 'Billie Eilish', title: 'WHEN WE ALL FALL ASLEEP, WHERE DO WE GO?', vinyl: { kind: 'solid', main: '#ffd23f', second: '#121214' } },
  { artist: 'Joy Division', title: 'Unknown Pleasures' },
  { artist: 'Bruce Springsteen', title: 'Born to Run' },
  { artist: 'Metallica', title: 'Master of Puppets' },
  { artist: 'Tame Impala', title: 'Currents' },
  { artist: 'Elton John', title: 'Goodbye Yellow Brick Road' },
  { artist: 'Oasis', title: '(What’s the Story) Morning Glory?' },
  { artist: 'Adele', title: '21' },
  { artist: 'Gorillaz', title: 'Demon Days', vinyl: { kind: 'solid', main: '#d7263d', second: '#f4f1ea' } },
  { artist: 'The Cure', title: 'Disintegration' },
  { artist: 'Black Sabbath', title: 'Paranoid' },
  { artist: 'Taylor Swift', title: 'folklore' },
  { artist: 'Radiohead', title: 'In Rainbows' },
  { artist: 'U2', title: 'The Joshua Tree' },
  { artist: 'Daft Punk', title: 'Discovery' },
  { artist: 'Blur', title: 'Parklife' },
  { artist: 'Queen', title: 'News of the World' },
  { artist: 'Arctic Monkeys', title: 'Whatever People Say I Am, That’s What I’m Not' },
  { artist: 'Red Hot Chili Peppers', title: 'Californication' },
  { artist: 'Pink Floyd', title: 'The Wall' },
  { artist: 'David Bowie', title: '“Heroes”' },
  { artist: 'Olivia Rodrigo', title: 'GUTS' },
  { artist: 'Metallica', title: 'Metallica' },
  { artist: 'The Beatles', title: 'Revolver' },
];

/** Albums whose cover or name isn't right for a page anyone can open, or whose cover is wrong. */
export const LEFT_OUT = [/houses of the holy/i, /^mother.s milk$/i, /^yesterday and today$/i, /^killing an arab/i, /^hotline bling$/i];
