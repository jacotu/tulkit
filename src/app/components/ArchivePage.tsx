import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { HoverJitterHeading } from './ui/HoverJitterHeading';
import archive01 from '../../assets/archive/archive-01.jpg';
import archive02 from '../../assets/archive/archive-02.jpg';
import archive03 from '../../assets/archive/archive-03.jpg';
import archive04 from '../../assets/archive/archive-04.jpg';
import archive05 from '../../assets/archive/archive-05.jpg';
import archive06 from '../../assets/archive/archive-06.jpg';
import archive07 from '../../assets/archive/archive-07.jpg';
import archive08 from '../../assets/archive/archive-08.jpg';
import archive09 from '../../assets/archive/archive-09.jpg';
import archive10 from '../../assets/archive/archive-10.jpg';
import archive11 from '../../assets/archive/archive-11.jpg';
import archive12 from '../../assets/archive/archive-12.jpg';
import hamiltonBodybuilder from '../../assets/archive/editorial/hamilton-bodybuilder.jpg';
import hamiltonHomes1956 from '../../assets/archive/editorial/hamilton-homes-1956.png';
import hamiltonSketchbookPostcard from '../../assets/archive/editorial/hamilton-sketchbook-postcard.png';
import hamiltonInteriorStudy from '../../assets/archive/editorial/hamilton-interior-study.png';
import hamiltonWhiteAlbum from '../../assets/archive/editorial/hamilton-white-album.png';
import hamiltonFourSelfPortraits from '../../assets/archive/editorial/hamilton-four-self-portraits.png';
import yagakiStreet from '../../assets/archive/editorial/yagaki-street.png';
import yagakiBanisterDetail from '../../assets/archive/editorial/yagaki-banister-detail.png';
import yagakiClock from '../../assets/archive/editorial/yagaki-clock.png';
import yagakiSuddenWind from '../../assets/archive/editorial/yagaki-sudden-wind.png';
import yagakiWoodenInterior from '../../assets/archive/editorial/yagaki-wooden-interior.png';
import yagakiInteriorShadows from '../../assets/archive/editorial/yagaki-interior-shadows.jpeg';
import yagakiInterior from '../../assets/archive/editorial/yagaki-interior.png';
import yagakiStairs from '../../assets/archive/editorial/yagaki-stairs.png';
import bruguiereCutoutHero from '../../assets/archive/editorial/bruguiere-cutout-hero.jpeg';
import bruguiereTheatreStrike from '../../assets/archive/editorial/bruguiere-theatre-strike.png';
import bruguierePaperSeries from '../../assets/archive/editorial/bruguiere-paper-series.png';
import bruguiereDepthLayering from '../../assets/archive/editorial/bruguiere-depth-layering.png';
import bruguiereLightRhythms01 from '../../assets/archive/editorial/bruguiere-light-rhythms-01.png';
import bruguiereLightRhythms02 from '../../assets/archive/editorial/bruguiere-light-rhythms-02.png';
import bruguiereLightRhythms03 from '../../assets/archive/editorial/bruguiere-light-rhythms-03.png';
import bruguiereFilmFoto from '../../assets/archive/editorial/bruguiere-film-foto.png';
import bruguiereLateAbstraction from '../../assets/archive/editorial/bruguiere-late-abstraction.jpeg';
import bruguiereCommercialEra from '../../assets/archive/editorial/bruguiere-commercial-era.png';
import feiningerHero from '../../assets/archive/editorial/feininger-crystalline-hero.png';
import feiningerGelmeroda from '../../assets/archive/editorial/feininger-gelmeroda.png';
import feiningerGhostiesThree from '../../assets/archive/editorial/feininger-ghosties-three.png';
import feiningerGhostiesPhoto from '../../assets/archive/editorial/feininger-ghosties-photo.png';
import feiningerGhostiesFour from '../../assets/archive/editorial/feininger-ghosties-four.png';
import feiningerNewYork from '../../assets/archive/editorial/feininger-new-york.png';
import cohenShootingRange from '../../assets/archive/editorial/cohen-shooting-range.png';
import cohenBirdsOffice from '../../assets/archive/editorial/cohen-birds-office.png';
import cohenCloudOffice from '../../assets/archive/editorial/cohen-cloud-office.png';
import cohenPoolMural from '../../assets/archive/editorial/cohen-pool-mural.png';
import cohenComputerSchool from '../../assets/archive/editorial/cohen-computer-school.png';
import cohenModelLivingRoom from '../../assets/archive/editorial/cohen-model-living-room.png';
import { translateContent } from '../lib/content-copy';
import { formatMicrocopy } from '../lib/microtypography';
import { translateUiToken, type UILanguage } from '../lib/ui-copy';

type ArchiveFilter = 'all' | 'control' | 'spontaneity' | 'symbiosis';
type ArticleCategory = 'Control' | 'Spontaneity' | 'Symbiosis';
type StoryMode = 'report' | 'studio' | 'essay' | 'casefile' | 'dispatch' | 'fieldnote';

type PhotoAsset = {
  src: string;
  caption: string;
  credit?: string;
  position?: string;
  linkUrl?: string;
  scale?: number;
  frameless?: boolean;
  cardScale?: number;
  cardFilter?: string;
  cardHoverFilter?: string;
};

type ArticleReference = {
  title: string;
  publisher: string;
  url?: string;
};

type ArticleSection = {
  id: string;
  label: string;
  startBlock: number;
};

type StoryBlock =
  | {
      kind: 'paragraph';
      text: string;
      tone?: 'default' | 'dense' | 'lead';
    }
  | {
      kind: 'image';
      image: PhotoAsset;
      height?: number;
      position?: string;
    }
  | {
      kind: 'quote';
      text: string;
      credit: string;
    }
  | {
      kind: 'pair';
      left: PhotoAsset;
      right: PhotoAsset;
    }
  | {
      kind: 'triptych';
      images: [PhotoAsset, PhotoAsset, PhotoAsset];
    }
  | {
      kind: 'qa';
      question: string;
      answer: string;
    };

type ArticleData = {
  id: string;
  title: string;
  summary: string;
  category: ArticleCategory;
  mode: StoryMode;
  delay: number;
  cardHeight: number;
  sortOrder?: number;
  storyOffsetTop?: number;
  cover: PhotoAsset;
  hero: PhotoAsset;
  sourceTitle: string;
  sourcePublisher: string;
  sourceUrl?: string;
  references?: ArticleReference[];
  readMinutes?: number;
  sections: ArticleSection[];
  story: StoryBlock[];
};

const FALLBACK_IMAGE = archive01;

const MODE_THEME: Record<
  StoryMode,
  {
    panelBackground: string;
    panelBorder: string;
    quoteBackground: string;
    quoteBorder: string;
  }
> = {
  report: {
    panelBackground: 'var(--panel-subtle-bg)',
    panelBorder: 'var(--surface-border-soft)',
    quoteBackground: 'var(--accent-soft-bg)',
    quoteBorder: 'var(--accent-soft-border)',
  },
  studio: {
    panelBackground: 'var(--panel-soft-bg)',
    panelBorder: 'var(--surface-border-strong)',
    quoteBackground: 'var(--panel-soft-bg)',
    quoteBorder: 'var(--surface-border-strong)',
  },
  essay: {
    panelBackground: 'var(--panel-subtle-bg)',
    panelBorder: 'var(--surface-border-soft)',
    quoteBackground: 'var(--accent-soft-bg)',
    quoteBorder: 'var(--accent-soft-border)',
  },
  casefile: {
    panelBackground: 'var(--panel-soft-bg)',
    panelBorder: 'var(--surface-border-soft)',
    quoteBackground: 'var(--panel-soft-bg)',
    quoteBorder: 'var(--surface-border-strong)',
  },
  dispatch: {
    panelBackground: 'var(--panel-subtle-bg)',
    panelBorder: 'var(--surface-border-soft)',
    quoteBackground: 'var(--accent-soft-bg)',
    quoteBorder: 'var(--accent-soft-border)',
  },
  fieldnote: {
    panelBackground: 'var(--panel-subtle-bg)',
    panelBorder: 'var(--surface-border-strong)',
    quoteBackground: 'var(--panel-soft-bg)',
    quoteBorder: 'var(--surface-border-strong)',
  },
};

const CURATED_RELATED_ARTICLES: Partial<Record<string, string[]>> = {
  'hamilton-media-interior': ['feininger-crystalline-structures', 'cohen-empty-rooms'],
};

const ARTICLES: ArticleData[] = [
  {
    id: 'hamilton-media-interior',
    title: 'Hamilton\'s Homes: Collage, Circuits, Crisis',
    summary:
      'From postwar magazine cutouts to digital layering, Richard Hamilton\u2019s interiors reveal how public symbols infiltrate private life.',
    category: 'Symbiosis',
    mode: 'dispatch',
    delay: 0.06,
    cardHeight: 380,
    cover: {
      src: hamiltonHomes1956,
      caption: 'Archive thumbnail: Richard Hamilton, "Just what is it that makes today\u2019s homes so different?" (1992).',
    },
    hero: {
      src: hamiltonHomes1956,
      caption: 'Richard Hamilton, "Just what is it that makes today\u2019s homes so different?" (1992).',
      position: 'center 34%',
    },
    sourceTitle: "Just what is it that makes today's homes so different, so appealing?",
    sourcePublisher: 'Tate',
    sourceUrl:
      'https://www.tate.org.uk/art/artworks/hamilton-just-what-is-it-that-makes-todays-homes-so-different-p11358',
    references: [
      {
        title: "Just what is it that makes today's homes so different, so appealing?",
        publisher: 'Tate',
        url: 'https://www.tate.org.uk/art/artworks/hamilton-just-what-is-it-that-makes-todays-homes-so-different-p11358',
      },
      {
        title: 'Sketchbook number 29, postcard attached to page',
        publisher: 'Tate Images',
        url: 'https://www.tate-images.com/mc8777-Sketchbook-number-29-Postcard-attached-to-page.html',
      },
      {
        title: 'Interior Study (a) (1964)',
        publisher: 'Contemporary Art Society',
        url: 'https://contemporaryartsociety.org/objects/interior-study-1964',
      },
      {
        title: 'The Beatles celebrate "The Beatles" ("White Album") with special anniversary releases',
        publisher: 'The Beatles',
        url: 'https://www.thebeatles.com/beatles-celebrate-beatles-white-album-special-anniversary-releases',
      },
      {
        title: 'Four Self-Portraits - 05.3.81',
        publisher: 'Tate',
        url: 'https://www.tate.org.uk/art/artworks/hamilton-four-self-portraits-05-3-81-ar00141',
      },
    ],
    readMinutes: 10,
    sections: [
      { id: 'hamilton-setup', label: 'setup', startBlock: 0 },
      { id: 'hamilton-system', label: '1956 collage', startBlock: 2 },
      { id: 'hamilton-context', label: '1960s shift', startBlock: 4 },
      { id: 'hamilton-update', label: '1992 update', startBlock: 6 },
      { id: 'hamilton-transfer', label: 'afterlives', startBlock: 10 },
    ],
    story: [
      {
        kind: 'paragraph',
        tone: 'lead',
        text:
          'Richard Hamilton\u2019s career spans four decades of image recombination, from postwar magazine cutouts to digital layering. Born in 1922, he trained at the Royal Academy Schools before gravitating toward industrial design and the Independent Group. This collective examined mass media\u2019s encroachment on everyday perception during Britain\u2019s austere 1950s. Hamilton\u2019s method treats visual culture as raw material: advertisements, film stills, news images, assembled to expose their ideological weight. His collages map interiors as zones where public symbols infiltrate private life.',
      },
      {
        kind: 'image',
        image: {
          src: hamiltonSketchbookPostcard,
          caption: 'Sketchbook number 29, postcard attached to page.',
          credit: 'Source: Tate Images',
          linkUrl: 'https://www.tate-images.com/mc8777-Sketchbook-number-29-Postcard-attached-to-page.html',
        },
        height: 430,
        position: 'center 46%',
      },
      {
        kind: 'paragraph',
        text:
          'The 1956 collage Just What Is It That Makes Today\u2019s Homes So Different, So Appealing? established this approach. Produced for the This Is Tomorrow exhibition, it fills a living room with consumer icons: Ford logo on the lampshade, Hoover vacuum as rocket, tinned ham on the table, bodybuilder holding a Tootsie Pop marked "POP". The title derives from Ladies\' Home Journal, framing domesticity as advertising script. Scale governs attention. Central nude figures dominate, logos assert brand authority, peripheral details reward prolonged scanning. Analogue technique limits recombination to scissors and glue, yielding a fixed hierarchy.',
      },
      {
        kind: 'image',
        image: {
          src: hamiltonInteriorStudy,
          caption: 'Richard Hamilton, "Interior Study (a)" (1964).',
          credit: 'Source: Contemporary Art Society',
          linkUrl: 'https://contemporaryartsociety.org/objects/interior-study-1964',
        },
        height: 420,
        position: 'center center',
      },
      {
        kind: 'paragraph',
        text:
          'By the 1960s, Hamilton expanded into print and film, collaborating on The Beatles\' White Album cover and interviewing Marcel Duchamp. Technology enters his process: silkscreen, offset lithography, enabling serial variation. Domestic themes persist alongside political subjects like the Vietnam War in Kent State (1970). Interiors remain sites of tension, where personal refuge confronts mediated intrusion. Television and newsprint supply source material, shifting collage from static composition to temporal sequence.',
      },
      {
        kind: 'pair',
        left: {
          src: hamiltonWhiteAlbum,
          caption: 'Richard Hamilton\u2019s cover design for The Beatles\u2019 White Album (1968).',
          credit: 'Source: The Beatles',
          linkUrl: 'https://www.thebeatles.com/beatles-celebrate-beatles-white-album-special-anniversary-releases',
          position: 'center center',
        },
        right: {
          src: hamiltonHomes1956,
          caption: 'Richard Hamilton, "Just what is it that makes today\u2019s homes so different?" (1992).',
          position: 'center 34%',
        },
      },
      {
        kind: 'paragraph',
        text:
          'The 1992 work Just what is it that makes today\u2019s homes so different? marks a technical pivot. Commissioned by BBC, Hamilton adopts the Quantel Paintbox. "In 15 minutes I had something that would have taken days," he said of the process. Cameras document his learning curve: scanning a Spanish hotel postcard, enlarging circuit-board patterns for wallpaper, compositing figures from financial photographs and fitness magazines. Digital tools decouple form from material limits. The process itself becomes content.',
      },
      {
        kind: 'paragraph',
        text:
          'Context accumulates further layers by 1992. Gulf War televised live, AIDS epidemic visualized through activist graphics, financial markets digitized. Hamilton updates the 1956 cast: "The housewife has been replaced by a body-builder and the man is a City gent working on a computer," he explained. Windows frame tank warfare and satellite-monitored famine. Consumer satire extends into networked critique.',
      },
      {
        kind: 'paragraph',
        text:
          'Visual structure adapts to this density. Circuit walls establish electronic substrate. Planet-lamp overhead scales global events to domestic fixture. Figures anchor left-right polarity: sedentary data labor aligns with performative muscularity. Typographic elements, "DM" console label and all-caps warning sign, integrate as syntax, guiding eye flow across crises. Digital precision heightens contrast: neon bikini glows against grey interiors, red-yellow disc claims foreground. Attention distributes through competing claims.',
      },
      {
        kind: 'paragraph',
        text:
          'Hamilton\u2019s late collages integrate earlier motifs through accumulation. The hotel room, generic and global, replaces the 1956 parlour, reflecting chain-standardized space. Circuitry literalizes McLuhan\u2019s "medium is the message," positioning home as terminal. Reproducibility surges: laser print edition for Tate, video of creation process. Purpose extends from exhibition stunt to medium demonstration, revealing how interiors encode their era\u2019s infrastructures, advertising in 1956, informatics in 1992.',
      },
      {
        kind: 'image',
        image: {
          src: hamiltonBodybuilder,
          caption: 'Magazine bodybuilder clipping, the kind of source-image logic Hamilton turns into a pop sign.',
        },
        height: 430,
        position: 'center center',
      },
      {
        kind: 'paragraph',
        text:
          'These works track graphic forms\u2019 migration across technological regimes. From paper ephemera to pixel assets, Hamilton\u2019s interiors disclose systemic pressures: standardization of desire, acceleration of information, privatization of spectacle. Contemporary interfaces inherit this logic. Algorithmic layouts balance crisis feeds, commerce, performance, where pause and flow govern visibility as Hamilton\u2019s scaled signs once did.',
      },
      {
        kind: 'image',
        image: {
          src: hamiltonFourSelfPortraits,
          caption: 'Richard Hamilton, "Four Self-Portraits - 05.3.81" (1990).',
          credit: 'Source: Tate',
          linkUrl: 'https://www.tate.org.uk/art/artworks/hamilton-four-self-portraits-05-3-81-ar00141',
        },
        height: 430,
        position: 'center center',
      },
    ],
  },
  {
    id: 'yagaki-new-eye',
    title: 'The New Eye of Shikanosuke Yagaki',
    summary:
      'Yagaki transformed street, stair, and interior into repeatable systems of lines, surfaces, and mechanical vision.',
    category: 'Control',
    mode: 'essay',
    delay: 0.12,
    cardHeight: 380,
    storyOffsetTop: 52,
    cover: {
      src: yagakiStreet,
      caption: 'Archive thumbnail: Shikanosuke Yagaki, "Untitled (Street)".',
      cardFilter: 'brightness(0.98) saturate(0.94) contrast(1.01)',
      cardHoverFilter: 'brightness(1.08) saturate(1.01) contrast(1.05)',
    },
    hero: {
      src: yagakiStreet,
      caption: 'Shikanosuke Yagaki, "Untitled (Street)".',
      credit: 'Source: Tate',
      position: 'center center',
      linkUrl: 'https://www.tate.org.uk/art/artworks/yagaki-untitled-street-p13147',
    },
    sourceTitle: 'Untitled (Street)',
    sourcePublisher: 'Tate',
    sourceUrl: 'https://www.tate.org.uk/art/artworks/yagaki-untitled-street-p13147',
    references: [
      {
        title: 'Untitled (Street)',
        publisher: 'Tate',
        url: 'https://www.tate.org.uk/art/artworks/yagaki-untitled-street-p13147',
      },
      {
        title: 'Banister Detail',
        publisher: 'Tate',
        url: 'https://www.tate.org.uk/art/artworks/yagaki-banister-detail-p13183',
      },
      {
        title: 'Untitled (Clock)',
        publisher: 'Tate',
        url: 'https://www.tate.org.uk/art/artworks/yagaki-untitled-clock-p13149',
      },
      {
        title: 'Sudden Wind',
        publisher: 'Tate',
        url: 'https://www.tate.org.uk/art/artworks/yagaki-sudden-wind-p79906',
      },
      {
        title: 'Untitled (Interior of Wooden Building)',
        publisher: 'Tate',
        url: 'https://www.tate.org.uk/art/artworks/yagaki-untitled-interior-of-wooden-building-p79901',
      },
      {
        title: 'Interior Shadows',
        publisher: 'MutualArt',
        url: 'https://www.mutualart.com/Artwork/Interior-Shadows/57772BE355D2871D',
      },
      {
        title: 'Untitled (Interior)',
        publisher: 'Tate',
        url: 'https://www.tate.org.uk/art/artworks/yagaki-untitled-interior-p13146',
      },
      {
        title: 'Stairs',
        publisher: 'Tate',
        url: 'https://www.tate.org.uk/art/artworks/yagaki-stairs-p79902',
      },
    ],
    readMinutes: 9,
    sections: [
      { id: 'yagaki-object', label: 'object', startBlock: 0 },
      { id: 'yagaki-angles', label: 'angles', startBlock: 3 },
      { id: 'yagaki-rhythm', label: 'light rhythm', startBlock: 5 },
      { id: 'yagaki-press', label: 'press and print', startBlock: 9 },
      { id: 'yagaki-legacy', label: 'legacy', startBlock: 12 },
    ],
    story: [
      {
        kind: 'paragraph',
        tone: 'lead',
        text:
          'The career of Shikanosuke Yagaki (1897 \u2014 1966) marks a critical shift in the Japanese photographic landscape toward the aesthetic of the "Object" (Buttai). Based in Kyoto, Yagaki operated at the intersection of traditional craft and the emerging machine age, transforming the camera into a device for structural isolation. His method treated the local environment as a repository of graphic forms. By joining the Kyoto Camera Club and later aligning with the Shinko Shashin (New Photography) movement, Yagaki helped establish a visual syntax that prioritized the rhythmic repetition of lines over the sentimentality of the landscape.',
      },
      {
        kind: 'image',
        image: {
          src: yagakiBanisterDetail,
          caption: 'Shikanosuke Yagaki, "Banister Detail".',
          credit: 'Source: Tate',
          linkUrl: 'https://www.tate.org.uk/art/artworks/yagaki-banister-detail-p13183',
        },
        position: 'center center',
      },
      {
        kind: 'paragraph',
        text:
          'Early in his practice, Yagaki moved away from the soft-focus, narrative-driven imagery of the 1910s. He gravitated instead toward the inherent patterns found in industrial and urban architecture, reflecting a growing fascination with the surface and texture of modernity. This transition aligned his work with the international "New Objectivity" (Neue Sachlichkeit), where the lens functioned as a tool for clinical observation. The camera became an instrument for decontextualizing the everyday, stripping telephone wires, staircases, and factory chimneys of their utility to reveal a latent, mathematical beauty.',
      },
      {
        kind: 'paragraph',
        text:
          'The manipulation of perspective in Yagaki\u2019s photography was a process of deliberate, spatial compression. He utilized bird\u2019s-eye and worm\u2019s-eye angles to flatten the perception of depth, turning three-dimensional cityscapes into two-dimensional grid systems. This technique reduced the urban sprawl of Kyoto and Osaka to essential geometric components \u2014 circles, triangles, and parallel lines. By forcing a radical shift in the viewer\u2019s point of view, Yagaki disclosed the hidden order of the modern environment, effectively mapping the world through the lens of a graphic designer.',
      },
      {
        kind: 'pair',
        left: {
          src: yagakiClock,
          caption: 'Shikanosuke Yagaki, "Untitled (Clock)".',
          credit: 'Source: Tate',
          linkUrl: 'https://www.tate.org.uk/art/artworks/yagaki-untitled-clock-p13149',
        },
        right: {
          src: yagakiSuddenWind,
          caption: 'Shikanosuke Yagaki, "Sudden Wind".',
          credit: 'Source: Tate',
          linkUrl: 'https://www.tate.org.uk/art/artworks/yagaki-sudden-wind-p79906',
        },
      },
      {
        kind: 'paragraph',
        text:
          'Technical evolution in the 1930s led Yagaki to explore the rhythmic potential of light and shadow as independent subjects. This process involved capturing the interplay of shadows on corrugated iron or the reflection of light on polished surfaces, resulting in a series of works that decoupled form from its material identity. The photograph was no longer a record of a place, but a study of the frequency of lines. In these compositions, the repetition of a single motif became the primary content, as the camera\u2019s mechanical eye identified patterns that remained invisible to the casual observer.',
      },
      {
        kind: 'image',
        image: {
          src: yagakiWoodenInterior,
          caption: 'Shikanosuke Yagaki, "Untitled (Interior of Wooden Building)".',
          credit: 'Source: Tate',
          linkUrl: 'https://www.tate.org.uk/art/artworks/yagaki-untitled-interior-of-wooden-building-p79901',
        },
        position: 'center center',
      },
      {
        kind: 'paragraph',
        text:
          'Yagaki furthered this deconstruction through the use of high-contrast printing, a technique that emphasized the tactile quality of his subjects. By pushing the boundaries of exposure, he allowed the textures of wood, metal, and stone to assert a physical presence on the paper. These works reveal a systemic pressure to synchronize the human gaze with the precision of the machine. The world is reduced to a series of surfaces, where the photograph functions as a bridge between the physical reality of the object and the abstract realm of pure form.',
      },
      {
        kind: 'image',
        image: {
          src: yagakiInteriorShadows,
          caption: 'Shikanosuke Yagaki, "Interior Shadows".',
          credit: 'Source: MutualArt',
          linkUrl: 'https://www.mutualart.com/Artwork/Interior-Shadows/57772BE355D2871D',
        },
        position: 'center center',
      },
      {
        kind: 'paragraph',
        text:
          'During the height of the pre-war avant-garde, Yagaki\u2019s influence expanded through his contributions to major photographic journals, where his work acted as a terminal for new conceptual frameworks. His images of traditional Kyoto motifs, such as bamboo fences or tiled roofs, became sites of tension where ancient craft met the mediated influence of modernist geometry. Scale and repetition dictated the viewer\u2019s attention, elevating the mundane to the status of a structural monument. The analog process \u2014 the careful framing and chemical development \u2014 established a fixed hierarchy of vision that prioritized the rhythmic over the anecdotal.',
      },
      {
        kind: 'image',
        image: {
          src: yagakiInterior,
          caption: 'Shikanosuke Yagaki, "Untitled (Interior)".',
          credit: 'Source: Tate',
          linkUrl: 'https://www.tate.org.uk/art/artworks/yagaki-untitled-interior-p13146',
        },
        position: 'center center',
      },
      {
        kind: 'paragraph',
        text:
          'The "New Eye" developed by Yagaki in this period persisted through the mid-20th century, informing the development of Japanese graphic design and architectural photography. His images document the standardization of the urban environment and the shift toward a more analytical mode of seeing. The rhythmic structures in his work operate as deliberate components of a visual syntax, anticipating the minimalist and conceptual aesthetics that would eventually define Japanese art in the post-war era.',
      },
      {
        kind: 'image',
        image: {
          src: yagakiStairs,
          caption: 'Shikanosuke Yagaki, "Stairs".',
          credit: 'Source: Tate',
          linkUrl: 'https://www.tate.org.uk/art/artworks/yagaki-stairs-p79902',
        },
        position: 'center center',
      },
      {
        kind: 'paragraph',
        text:
          'These compositions track the migration of structural forms into the modern infrastructure of visibility. From the industrial textures of the 1930s to the contemporary urban grid, Yagaki\u2019s interiors and streetscapes disclose how systemic pressures organize space into repeatable units. The photograph acts as an interface where the historical city is reformatted into a terminal of lines and planes, establishing the home and the street as sites of a continuous, engineered gaze.',
      },
    ],
  },
  {
    id: 'bruguiere-cutout-future',
    title: 'The Cut-out of the Future',
    summary:
      'Bruguiere turned paper, shadow, and staged illumination into a system where photography records luminous structure rather than scene.',
    category: 'Spontaneity',
    mode: 'essay',
    delay: 0.18,
    cardHeight: 380,
    sortOrder: 4,
    cover: {
      src: bruguiereCutoutHero,
      caption: 'Archive thumbnail: Francis Bruguiere, cut-paper study.',
      cardScale: 1.12,
    },
    hero: {
      src: bruguiereCutoutHero,
      caption: 'Francis Bruguiere, cut-paper abstraction.',
      credit: 'Source: Collector Daily',
      position: 'center center',
      linkUrl: 'https://collectordaily.com/galleries/benjamin-ogilvy-projects/',
      scale: 1.15,
      frameless: true,
    },
    sourceTitle: 'Benjamin Ogilvy Projects',
    sourcePublisher: 'Collector Daily',
    sourceUrl: 'https://collectordaily.com/galleries/benjamin-ogilvy-projects/',
    references: [
      {
        title: 'When Actors\u2019 Equity Staged Its First Strike',
        publisher: 'American Theatre',
        url: 'https://www.americantheatre.org/2013/03/01/when-actors-equity-staged-its-first-strike/',
      },
      {
        title: 'Benjamin Ogilvy Projects',
        publisher: 'Collector Daily',
        url: 'https://collectordaily.com/galleries/benjamin-ogilvy-projects/',
      },
      {
        title: 'Artist of the Moment: Photographer Francis Bruguiere',
        publisher: 'Galaxy of Art',
        url: 'https://galaxyofart.wordpress.com/2019/03/16/artist-of-the-moment-photographer-francis-bruguiere/',
      },
      {
        title: 'Light Rhythms',
        publisher: 'Light Cone',
        url: 'https://lightcone.org/en/film-5793-light-rhythms',
      },
      {
        title: 'Photograph by Francis Bruguiere',
        publisher: 'MoMA',
        url: 'https://www.moma.org/collection/works/51483?artist_id=824&page=1&sov_referrer=artist',
      },
    ],
    readMinutes: 9,
    sections: [
      { id: 'bruguiere-origin', label: 'origin', startBlock: 0 },
      { id: 'bruguiere-cut-paper', label: 'cut-paper', startBlock: 3 },
      { id: 'bruguiere-sequence', label: 'sequence', startBlock: 6 },
      { id: 'bruguiere-cinema', label: 'cinema', startBlock: 8 },
      { id: 'bruguiere-legacy', label: 'legacy', startBlock: 11 },
    ],
    story: [
      {
        kind: 'paragraph',
        tone: 'lead',
        text:
          'The practice of Francis Joseph Bruguiere (1879 \u2014 1945) rests on the conviction that photography finds its primary subject in the behavior of light as it encounters resistance. While his early formation in San Francisco and New York was rooted in the tonal landscapes of Pictorialism, his mature work represents an intentional shift away from representational clarity. Bruguiere began to treat the studio as a construction site for the subconscious, utilizing the camera as a sculptor\u2019s tool for spatial definition. By the mid-1920s, he had replaced the traditional world of faces and places with a rigorous, non-objective formalism where the frame functioned as a terminal for the orchestration of photons.',
      },
      {
        kind: 'pair',
        left: {
          src: bruguiereTheatreStrike,
          caption: 'The theatrical context that informed Bruguiere\u2019s sense of staged illumination.',
          credit: 'Source: American Theatre',
          linkUrl: 'https://www.americantheatre.org/2013/03/01/when-actors-equity-staged-its-first-strike/',
        },
        right: {
          src: bruguierePaperSeries,
          caption: 'Bruguiere\u2019s cut-paper abstractions reframed the studio as a light instrument.',
          credit: 'Source: MoMA',
          linkUrl: 'https://www.moma.org/collection/works/45028?artist_id=824&page=1&sov_referrer=artist',
        },
      },
      {
        kind: 'paragraph',
        text:
          'This progression toward pure abstraction emerged from the controlled environments of the stage, particularly through his 1919 involvement with the New York Theatre Guild. Working alongside avant-garde set designers like Lee Simonson, Bruguiere recognized that artificial illumination could dissolve the boundaries of physical space, allowing shadows to function as structural volumes. This fascination led to the 1923 creation of his "cut-paper" series \u2014 intricate, hand-sliced paper forms that served as the scaffolding for his lens. In these works, the paper exists as a substrate while the content resides in the rhythm of light reflected and channeled through the folds.',
      },
      {
        kind: 'image',
        image: {
          src: bruguiereDepthLayering,
          caption: 'Bruguiere\u2019s paper constructions become tonal architecture through controlled lighting.',
          credit: 'Source: Galaxy of Art',
          linkUrl: 'https://galaxyofart.wordpress.com/2019/03/16/artist-of-the-moment-photographer-francis-bruguiere/',
        },
        position: 'center center',
      },
      {
        kind: 'paragraph',
        text:
          'The manipulation of depth in these compositions was a process of deliberate, tonal layering. Bruguiere utilized multiple light sources to animate the static edges of his paper constructions, turning a single white sheet into a complex hierarchy of shifting greys. This technique allowed a small paper cut to assume monumental proportions, mimicking the scale of a cathedral or a mountain range. Through this dislocation of size and material, he disclosed a psychological architecture influenced by the burgeoning field of psychoanalysis, mapping the movements of the mind through the modulation of electricity.',
      },
      {
        kind: 'paragraph',
        text:
          'Technical evolution during his move to London in 1928 saw Bruguiere pushing the medium toward the limits of temporal sequence. He experimented with multiple exposures on a single plate, allowing light to accumulate over time. This process decoupled the photograph from a fixed point in reality, resulting in images that appear to be in a state of constant vibration. The photograph became a record of duration rather than a frozen slice of time. In these works, the subject is the flux itself \u2014 the way a beam travels across a surface, leaving a ghostly, layered residue of its passage.',
      },
      {
        kind: 'triptych',
        images: [
          {
            src: bruguiereLightRhythms01,
            caption: 'Light Rhythms still.',
            credit: 'Source: Light Cone',
            linkUrl: 'https://lightcone.org/en/film-5793-light-rhythms',
          },
          {
            src: bruguiereLightRhythms02,
            caption: 'Light Rhythms still.',
            credit: 'Source: Light Cone',
            linkUrl: 'https://lightcone.org/en/film-5793-light-rhythms',
          },
          {
            src: bruguiereLightRhythms03,
            caption: 'Light Rhythms still.',
            credit: 'Source: Light Cone',
            linkUrl: 'https://lightcone.org/en/film-5793-light-rhythms',
          },
        ],
      },
      {
        kind: 'paragraph',
        text:
          'Bruguiere furthered this deconstruction by moving into experimental cinema with the 1930 film Light Rhythms, produced in collaboration with Oswell Blakeston. This project translated his static paper abstractions into a temporal sequence, where the forms were animated by the changing intensity of lamps synchronized to a rhythmic score. These experiments reveal a systemic pressure to bridge the gap between the still image and the moving eye. The world is reduced to a series of luminous frequencies, where the film frame functions as a terminal for the transmission of pure energy, removed from the obligation to represent the human form.',
      },
      {
        kind: 'image',
        image: {
          src: bruguiereFilmFoto,
          caption: 'Bruguiere\u2019s inclusion in Film und Foto aligned his light studies with New Vision photography.',
          credit: 'Source: MoMA',
          linkUrl: 'https://www.moma.org/collection/works/51483?artist_id=824&page=1&sov_referrer=artist',
        },
        position: 'center center',
      },
      {
        kind: 'paragraph',
        text:
          'His inclusion in the landmark 1929 Film und Foto exhibition in Stuttgart solidified his position within the international "New Vision" movement. Alongside figures like Laszlo Moholy-Nagy, Bruguiere demonstrated that the camera could function as an analytical instrument capable of capturing what remains invisible to natural perception. During his late career in Britain, this analytical rigor was repurposed for the commercial sphere, notably through commissions for the General Post Office and Imperial Airways. Scale and texture governed the viewer\u2019s attention in these works, elevating mundane mechanical components to the status of structural icons.',
      },
      {
        kind: 'pair',
        left: {
          src: bruguiereLateAbstraction,
          caption: 'Late abstraction by Bruguiere.',
          credit: 'Source: Galaxy of Art',
          linkUrl: 'https://galaxyofart.wordpress.com/2019/03/16/artist-of-the-moment-photographer-francis-bruguiere/',
        },
        right: {
          src: bruguiereCommercialEra,
          caption: 'Commercial-era light study.',
          credit: 'Source: Galaxy of Art',
          linkUrl: 'https://galaxyofart.wordpress.com/2019/03/16/artist-of-the-moment-photographer-francis-bruguiere/',
        },
      },
      {
        kind: 'paragraph',
        text:
          'Bruguiere\u2019s late abstractions track the migration of graphic forms from the physical cut-out to a purely conceptual substrate. By stripping the image of its narrative duty, he disclosed a systemic logic where space is defined not by architecture, but by the frequency and angle of light. This reduction of the world to luminous data anticipates the contemporary interface, where visibility is engineered through the same modulation of brightness and shadow that Bruguiere first calibrated in his London studio.',
      },
      {
        kind: 'paragraph',
        text:
          'The frame remains a terminal of engineered illumination. From the hand-cut paper of the 1920s to the algorithmic light of the present, Bruguiere\u2019s work reveals the persistent infrastructure behind the image: a world reformatted into repeatable units of radiance. His interiors and light-studies establish the home and the screen as sites where the gaze is not merely recorded, but systematically constructed through the movement of pure energy.',
      },
    ],
  },
  {
    id: 'feininger-crystalline-structures',
    title: 'Crystalline Structures and Playful Figures',
    summary:
      'Feininger treated churches, seascapes, streets, and ghosties as the same problem of intersecting planes, rhythmic structure, and transparent space.',
    category: 'Control',
    mode: 'essay',
    delay: 0.24,
    cardHeight: 380,
    sortOrder: 3,
    cover: {
      src: feiningerGelmeroda,
      caption: 'Archive thumbnail: Lyonel Feininger, architectural composition.',
      cardScale: 1.05,
    },
    hero: {
      src: feiningerHero,
      caption: 'A crystalline Feininger seascape where horizon and light dissolve into transparent planes.',
      credit: 'Source: The Guardian',
      position: 'center center',
      linkUrl: 'https://www.theguardian.com/artanddesign/gallery/2012/mar/07/painting#img-2',
    },
    sourceTitle: 'Lyonel Feininger: From Manhattan To The Bauhaus',
    sourcePublisher: 'The Guardian',
    sourceUrl: 'https://www.theguardian.com/artanddesign/gallery/2012/mar/07/painting',
    references: [
      {
        title: 'Lyonel Feininger: From Manhattan To The Bauhaus',
        publisher: 'The Guardian',
        url: 'https://www.theguardian.com/artanddesign/gallery/2012/mar/07/painting',
      },
      {
        title: '\u201cFrom Papileo with Much Love\u201d: Lyonel Feininger\u2019s Ghosties',
        publisher: 'National Gallery of Canada',
        url: 'https://www.gallery.ca/magazine/your-collection/from-papileo-with-much-love-lyonel-feiningers-ghosties',
      },
      {
        title: 'The Face of New York in the 1940s Through Andreas Feininger\'s Lens',
        publisher: 'Vintage Everyday',
        url: 'https://www.vintag.es/2017/10/the-face-of-new-york-in-1940s-through.html',
      },
    ],
    readMinutes: 8,
    sections: [
      { id: 'feininger-structure', label: 'crystalline order', startBlock: 0 },
      { id: 'feininger-gelmeroda', label: 'gelmeroda', startBlock: 3 },
      { id: 'feininger-bauhaus', label: 'bauhaus', startBlock: 5 },
      { id: 'feininger-ghosties', label: 'ghosties', startBlock: 6 },
      { id: 'feininger-new-york', label: 'new york', startBlock: 12 },
    ],
    story: [
      {
        kind: 'paragraph',
        tone: 'lead',
        text:
          'The development of the work of Lyonel Feininger (1871\u20131956) represents a distinctive convergence of architectural structure, musical rhythm, and spatial transparency within the European avant-garde. Initially recognized as a highly accomplished caricaturist and later as one of the earliest masters associated with the Bauhaus after its founding in 1919, Feininger gradually redirected his practice toward a systematic exploration of form through intersecting geometric planes. In these works the canvas became less a surface for representation than a site for the construction of layered space.',
      },
      {
        kind: 'paragraph',
        text:
          'Moving away from the dynamism associated with Italian Futurism, Feininger developed a visual language in which the internal structure of the motif took precedence over narrative or descriptive detail. Architectural forms, ships, and village streets were reorganized into crystalline arrangements of angular planes. Rather than depicting motion, he sought to reveal the latent geometry underlying the visible world.',
      },
      {
        kind: 'image',
        image: {
          src: feiningerGelmeroda,
          caption: 'Architectural motifs are reorganized into angular, translucent planes rather than descriptive streets.',
          credit: 'Source: The Guardian',
          linkUrl: 'https://www.theguardian.com/artanddesign/gallery/2012/mar/07/painting',
        },
      },
      {
        kind: 'paragraph',
        text:
          'A crucial catalyst for this transformation was Feininger\u2019s sustained engagement with the late Gothic architecture of central Germany, particularly the church at Gelmeroda near Weimar. Beginning before the First World War and continuing through the 1920s, he repeatedly returned to this motif. In his paintings the heavy stone mass of the church dissolves into luminous, translucent planes, allowing interior and exterior spatial impressions to coexist. Sky, tower, and landscape are subjected to the same geometric order, producing compositions in which atmosphere is articulated through the interaction of light and structure.',
      },
      {
        kind: 'paragraph',
        text:
          'The manipulation of depth in these paintings depended on careful tonal stratification. Feininger employed relatively restrained palettes and thin layers of oil paint to build a hierarchy of overlapping planes. Through this method a single architectural line might extend visually across large distances, linking terrestrial structures with the surrounding sky. The result is a spatial system that evokes musical organization: a measured interplay of repeating forms, comparable in spirit to the contrapuntal clarity of the works of Johann Sebastian Bach, whose music Feininger admired and frequently performed as an amateur violinist.',
      },
      {
        kind: 'paragraph',
        text:
          'During his years at the Bauhaus, Feininger also explored the possibilities of graphic reduction through the woodcut. The medium demanded a decisive simplification of form, transforming his architectural motifs into stark arrangements of black and white. These prints reduce the visual field to essential structural tensions\u2014bridges, towers, and sailing ships rendered as skeletal frameworks held together by the precise balance of linear forces. Notably, Feininger\u2019s woodcut Cathedral served as the frontispiece of the Bauhaus Manifesto of 1919.',
      },
      {
        kind: 'image',
        image: {
          src: feiningerGhostiesPhoto,
          caption: 'Hand-carved figures reveal the toy-based origin of Feininger\u2019s little people.',
          credit: 'Source: National Gallery of Canada',
          linkUrl: 'https://www.gallery.ca/magazine/your-collection/from-papileo-with-much-love-lyonel-feiningers-ghosties',
        },
      },
      {
        kind: 'image',
        image: {
          src: feiningerGhostiesThree,
          caption: 'Watercolour ghosties translate structural drawing into playful figuration.',
          credit: 'Source: National Gallery of Canada',
          linkUrl: 'https://www.gallery.ca/magazine/your-collection/from-papileo-with-much-love-lyonel-feiningers-ghosties',
        },
      },
      {
        kind: 'image',
        image: {
          src: feiningerGhostiesFour,
          caption: 'The ghosties preserve the same scaffold logic found in the churches and ships.',
          credit: 'Source: National Gallery of Canada',
          linkUrl: 'https://www.gallery.ca/magazine/your-collection/from-papileo-with-much-love-lyonel-feiningers-ghosties',
        },
      },
      {
        kind: 'paragraph',
        text:
          'Alongside these monumental architectural compositions, Feininger cultivated a more intimate graphic practice in a series of small drawings and watercolours populated by whimsical figures that he referred to as \u201cghosties,\u201d \u201cmanikins,\u201d or \u201clittle people.\u201d Many of these images originated in toys and carved figures he made for his children, yet they reveal the same structural thinking that underlies his architectural works. Constructed from fragile frameworks of intersecting lines, the ghosties resemble miniature scaffolds\u2014figures whose bodies are assembled from angular segments rather than modeled mass. In this way the playful creatures echo the skeletal geometry of towers, masts, and bridges in Feininger\u2019s larger compositions.',
      },
      {
        kind: 'paragraph',
        text:
          'These drawings also reconnect Feininger with an earlier phase of his career as a caricaturist and illustrator at the turn of the twentieth century. Their expressive linear construction and slightly exaggerated proportions recall the graphic language of cartoons, while their angular articulation aligns them with the geometric sensibility that shaped his modernist paintings.',
      },
      {
        kind: 'paragraph',
        text:
          'Feininger\u2019s international reputation was further consolidated through his participation in the artist group The Blue Four, formed in 1924 by Wassily Kandinsky, Paul Klee, Feininger himself, and Alexej von Jawlensky. The group promoted modernist art internationally, particularly in the United States, and emphasized the spiritual and structural dimensions of abstraction.',
      },
      {
        kind: 'image',
        image: {
          src: feiningerNewYork,
          caption: 'A New York street image from the Feininger orbit extends the article\u2019s urban coda.',
          credit: 'Source: Vintage Everyday',
          linkUrl: 'https://www.vintag.es/2017/10/the-face-of-new-york-in-1940s-through.html',
        },
      },
      {
        kind: 'paragraph',
        text:
          'After emigrating to the United States in 1937, Feininger redirected his attention toward the urban architecture of New York. The vertical rhythm of Manhattan\u2019s skyscrapers offered a modern counterpart to the Gothic churches that had long occupied his imagination. In these late works the grid of steel and glass becomes a monumental spatial structure, echoing the compositional logic that had defined his earlier European landscapes.',
      },
      {
        kind: 'paragraph',
        text:
          'Across his career, Feininger pursued a consistent objective: the revelation of an underlying structural order within the visible world. Whether depicting medieval village churches, sailing vessels, imaginary figures, or modern skyscrapers, he consistently conceived forms as networks of intersecting lines and planes. In this sense his paintings and drawings anticipate later visual cultures of architectural transparency, where space is articulated through layered geometries rather than solid mass.',
      },
    ],
  },
  {
    id: 'cohen-empty-rooms',
    title: 'Empty Rooms, Human Traces',
    summary:
      'Cohen\u2019s interiors stage offices, pools, classrooms, and simulation rooms as quiet theatres where institutional behavior is arranged before a person appears.',
    category: 'Control',
    mode: 'essay',
    delay: 0.3,
    cardHeight: 380,
    sortOrder: 2.5,
    cover: {
      src: cohenBirdsOffice,
      caption: 'Archive thumbnail: Lynne Cohen, office interior.',
    },
    hero: {
      src: cohenBirdsOffice,
      caption: 'Lynne Cohen, office interior with suspended birds.',
      credit: 'Source: National Gallery of Canada',
      position: 'center center',
      linkUrl: 'https://www.gallery.ca/magazine/your-collection/lynne-cohen-art-surrounds-us',
    },
    sourceTitle: 'Lynne Cohen: Art Surrounds Us',
    sourcePublisher: 'National Gallery of Canada',
    sourceUrl: 'https://www.gallery.ca/magazine/your-collection/lynne-cohen-art-surrounds-us',
    references: [
      {
        title: 'There\'s lots to see between something and nothing',
        publisher: 'CBC',
        url: 'https://www.cbc.ca/news/canada/manitoba/there-s-lots-to-see-between-something-and-nothing-1.2607383',
      },
      {
        title: 'Lynne Cohen: Art Surrounds Us',
        publisher: 'National Gallery of Canada',
        url: 'https://www.gallery.ca/magazine/your-collection/lynne-cohen-art-surrounds-us',
      },
      {
        title: 'Computer School, Pittsburgh',
        publisher: 'National Gallery of Art',
        url: 'https://www.nga.gov/artworks/219059-computer-school-pittsburgh',
      },
      {
        title: 'Model Living Room',
        publisher: 'National Gallery of Art',
        url: 'https://www.nga.gov/artworks/222703-model-living-room',
      },
    ],
    readMinutes: 9,
    sections: [
      { id: 'cohen-traces', label: 'human traces', startBlock: 0 },
      { id: 'cohen-interiors', label: 'interiors', startBlock: 3 },
      { id: 'cohen-artifice', label: 'artifice', startBlock: 6 },
      { id: 'cohen-institutions', label: 'institutions', startBlock: 8 },
      { id: 'cohen-theatre', label: 'quiet theatres', startBlock: 12 },
    ],
    story: [
      {
        kind: 'paragraph',
        tone: 'lead',
        text:
          'The photographs of Lynne Cohen present rooms that appear strangely animated despite the complete absence of human figures. In one image, a row of mounted animal heads emerges from the tiled walls of an institutional stairwell. In another, a futuristic office desk stands before a decorative backdrop of drifting clouds whose paper surface has begun to curl and peel. These interiors feel suspended in time, as though something has just happened or is about to occur. The viewer enters spaces that seem quietly staged for human activity, yet the actors never appear.',
      },
      {
        kind: 'paragraph',
        text:
          'This absence is one of the defining strategies of Cohen\u2019s photography. Although people are almost never visible in her images, their presence is implied everywhere\u2014in the arrangement of furniture, in the traces of wear on surfaces, and in the strange theatricality of the environments she documents. The photographs therefore function as indirect portraits of human behaviour. Instead of depicting individuals, Cohen examines the spaces that shape how people act, learn, train, and perform their roles within modern institutions.',
      },
      {
        kind: 'image',
        image: {
          src: cohenCloudOffice,
          caption: 'An office staged against drifting clouds turns administration into d\u00e9cor and theatre at once.',
          credit: 'Source: National Gallery of Canada',
          linkUrl: 'https://www.gallery.ca/magazine/your-collection/lynne-cohen-art-surrounds-us',
        },
      },
      {
        kind: 'paragraph',
        text:
          'From the early 1970s onward, Cohen focused almost exclusively on interiors. Living rooms, offices, banquet halls, social clubs, classrooms, laboratories, and shooting ranges became the recurring subjects of her work. Photographed with large-format cameras, these spaces are rendered with remarkable clarity. Cohen typically used even lighting, deep focus, and frontal viewpoints, producing images whose neutral precision recalls architectural documentation. Yet this apparent neutrality also intensifies the peculiar atmosphere of the rooms. The viewer begins to notice small inconsistencies\u2014decorative motifs that feel misplaced, colours that appear slightly artificial, objects arranged in subtly irrational ways.',
      },
      {
        kind: 'paragraph',
        text:
          'Cohen\u2019s sensitivity to interior space can be traced to her early artistic training. Born in Racine, Wisconsin, in 1944, she initially studied sculpture and printmaking. Even before she turned to photography, she was interested in the architecture of everyday environments. Her early etchings and screenprints were based on diagrams of domestic rooms found in catalogues and instruction manuals. These images already reveal a fascination with how ordinary spaces are organized and presented for consumption.',
      },
      {
        kind: 'paragraph',
        text:
          'When Cohen began photographing interiors in 1971, she approached the camera almost as a sculptural tool. Using large-format equipment allowed her to record surfaces with extraordinary precision\u2014the shine of linoleum floors, the texture of vinyl upholstery, the reflective qualities of tiled walls. Such details become clues to the functions of the rooms and the social systems that produced them.',
      },
      {
        kind: 'image',
        image: {
          src: cohenPoolMural,
          caption: 'The promise of leisure frays as the indoor pool mural begins to bubble and detach.',
          credit: 'Source: National Gallery of Canada',
          linkUrl: 'https://www.gallery.ca/magazine/your-collection/lynne-cohen-art-surrounds-us',
        },
      },
      {
        kind: 'paragraph',
        text:
          'One photograph of an indoor swimming pool at a Pennsylvania resort illustrates this approach. The scene appears idyllic at first: behind the pool stretches a painted mural depicting a Mediterranean coastline. Yet closer inspection reveals that the surface of the painting has begun to bubble and detach from the wall, damaged by moisture. The illusion of leisure and escape quietly collapses, exposing the fragile artifice underlying the environment.',
      },
      {
        kind: 'image',
        image: {
          src: cohenComputerSchool,
          caption: 'Institutional signage and framed apertures convert the room into a diagram of training and control.',
          credit: 'Source: National Gallery of Art',
          linkUrl: 'https://www.nga.gov/artworks/219059-computer-school-pittsburgh',
        },
      },
      {
        kind: 'paragraph',
        text:
          'This interest in the visual character of the built environment places Cohen in dialogue with photographers associated with the exhibition New Topographics, including Lewis Baltz, Stephen Shore, and Bernd Becher and Hilla Becher. Like these artists, Cohen adopted a deliberately restrained visual language in order to examine the structures of contemporary environments. However, while many of the photographers associated with New Topographics focused on landscapes and urban development, Cohen directed her attention inward, toward the institutional interiors where everyday routines are organized and rehearsed.',
      },
      {
        kind: 'image',
        image: {
          src: cohenModelLivingRoom,
          caption: 'Domestic space appears as a behavioural set already prepared for its absent inhabitants.',
          credit: 'Source: National Gallery of Art',
          linkUrl: 'https://www.nga.gov/artworks/222703-model-living-room',
        },
      },
      {
        kind: 'paragraph',
        text:
          'At the same time, her practice also resonates with the conceptual strategies of Marcel Duchamp. Cohen frequently described the spaces she photographed as if they were already complete works of art. Rather than constructing elaborate scenes, she encountered them as ready-made compositions\u2014arrangements produced unintentionally by architecture, design, and institutional logic.',
      },
      {
        kind: 'paragraph',
        text:
          'Across her career, Cohen gradually expanded the scale and scope of her work. Later photographs introduced colour and were printed at larger dimensions, immersing the viewer more fully within the spatial structure of the depicted rooms. Her subjects also shifted toward more restricted environments, including military training facilities and simulation rooms designed to rehearse real-world scenarios. Despite these changes, the central premise of her work remained remarkably consistent: modern experience is often staged within carefully designed environments that shape how people perceive and behave.',
      },
      {
        kind: 'image',
        image: {
          src: cohenShootingRange,
          caption: 'Later rooms make the disciplinary logic explicit by staging behavior as simulation.',
          credit: 'Source: CBC',
          linkUrl: 'https://www.cbc.ca/news/canada/manitoba/there-s-lots-to-see-between-something-and-nothing-1.2607383',
        },
      },
      {
        kind: 'paragraph',
        text:
          'Cohen\u2019s photographs ultimately reveal how thoroughly contemporary life is structured by such spaces. Offices, classrooms, laboratories, and training facilities appear as quiet theatres of modern existence\u2014places where behaviour is rehearsed long before it becomes visible in public life. By photographing these interiors with calm precision, Cohen transforms them into subtle but revealing portraits of the systems that organize the world around us.',
      },
    ],
  },
];

const countWords = (value: string) =>
  value
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;

const countArticleWords = (article: ArticleData) => {
  let words = countWords(article.title) + countWords(article.summary);

  for (const block of article.story) {
    if (block.kind === 'paragraph') words += countWords(block.text);
    if (block.kind === 'quote') words += countWords(block.text) + countWords(block.credit);
    if (block.kind === 'qa') words += countWords(block.question) + countWords(block.answer);
    if (block.kind === 'image') words += countWords(block.image.caption) + countWords(block.image.credit || '');
    if (block.kind === 'pair') {
      words +=
        countWords(block.left.caption) +
        countWords(block.left.credit || '') +
        countWords(block.right.caption) +
        countWords(block.right.credit || '');
    }
    if (block.kind === 'triptych') {
      for (const image of block.images) {
        words += countWords(image.caption) + countWords(image.credit || '');
      }
    }
  }

  return words;
};

const estimateReadMinutes = (article: ArticleData, wordsPerMinute = 185) => {
  const words = countArticleWords(article);
  if (words === 0) return 7;
  return Math.max(7, Math.ceil(words / Math.max(130, wordsPerMinute)));
};

const getArticleReadMinutes = (article: ArticleData) => {
  if (typeof article.readMinutes === 'number' && article.readMinutes > 0) {
    return Math.max(7, article.readMinutes);
  }
  return estimateReadMinutes(article);
};

const ARTICLE_META_TIME_STYLE: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  color: 'var(--color-text-muted)',
  whiteSpace: 'nowrap',
};

const ARTICLE_CAPTION_STYLE: CSSProperties = {
  color: 'var(--color-text-muted)',
  maxWidth: '74ch',
};

const ARTICLE_BODY_STYLE: CSSProperties = {
  color: 'var(--color-text-soft)',
  maxWidth: '68ch',
  fontSize: 'clamp(1.035rem, 1.005rem + 0.14vw, 1.11rem)',
  lineHeight: 1.72,
};

const ARTICLE_DENSE_STYLE: CSSProperties = {
  color: 'var(--color-text-soft)',
  maxWidth: '68ch',
  fontSize: 'clamp(0.985rem, 0.965rem + 0.08vw, 1.03rem)',
  lineHeight: 1.68,
};

const ARTICLE_LEAD_STYLE: CSSProperties = {
  color: 'var(--color-text-soft)',
  maxWidth: '66ch',
};

const ARTICLE_ASIDE_LABEL_STYLE: CSSProperties = {
  color: 'var(--color-text-faint)',
  letterSpacing: '0.018em',
};

const formatNarrative = (text: string, language: UILanguage = 'en') => formatMicrocopy(translateContent(text, language), { keepWidow: true });

function ArticleMeta({
  category,
  readMinutes,
  compact = false,
  language = 'en',
}: {
  category: ArticleCategory;
  readMinutes: number;
  compact?: boolean;
  language?: UILanguage;
}) {
  const railGap = compact ? '5px' : '7px';
  const formatUi = (text: string) => formatMicrocopy(translateUiToken(text, language), { keepWidow: false });

  return (
    <div
      className="inline-flex items-center flex-wrap"
      style={{
        gap: railGap,
      }}
    >
      <span
        className="type-caption"
        style={{
          color: 'var(--color-accent)',
          whiteSpace: 'nowrap',
        }}
      >
        {formatUi(category.toLowerCase())}
      </span>
      <span
        className="type-caption"
        aria-hidden="true"
        style={{ color: 'var(--color-text-faint)' }}
      >
        /
      </span>
      <span className="type-caption" style={ARTICLE_META_TIME_STYLE}>
        {formatUi(`${readMinutes} min read`)}
      </span>
    </div>
  );
}

function ArchiveImage({
  src,
  fallbackSrc,
  alt,
  className,
  style,
}: {
  src?: string;
  fallbackSrc?: string;
  alt: string;
  className?: string;
  style?: CSSProperties;
}) {
  const [resolvedSrc, setResolvedSrc] = useState(src || fallbackSrc || '');

  useEffect(() => {
    setResolvedSrc(src || fallbackSrc || '');
  }, [src, fallbackSrc]);

  const handleError = () => {
    if (fallbackSrc && resolvedSrc !== fallbackSrc) {
      setResolvedSrc(fallbackSrc);
      return;
    }
    setResolvedSrc('');
  };

  if (!resolvedSrc) {
    return (
      <div
        className={className}
        style={{
          ...style,
          background:
            'linear-gradient(135deg, var(--panel-soft-bg), var(--panel-subtle-bg))',
        }}
      />
    );
  }

  return (
    <img
      alt={alt}
      src={resolvedSrc}
      className={className}
      style={style}
      loading="lazy"
      decoding="async"
      onError={handleError}
    />
  );
}

export function ArchivePage({
  onNavigateToIdeas,
  selectedFilter: controlledFilter,
  onFilterChange,
  language = 'en',
}: {
  onNavigateToIdeas: () => void;
  selectedFilter?: ArchiveFilter;
  onFilterChange?: (filter: ArchiveFilter) => void;
  language?: UILanguage;
}) {
  const [internalFilter, setInternalFilter] = useState<ArchiveFilter>('all');
  const selectedFilter = controlledFilter ?? internalFilter;
  const setSelectedFilter = onFilterChange ?? setInternalFilter;

  const [selectedArticleId, setSelectedArticleId] = useState<string | null>(null);
  const [showDropdown, setShowDropdown] = useState(false);
  const [cardsLoaded, setCardsLoaded] = useState(false);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [activeSectionId, setActiveSectionId] = useState<string | null>(null);

  const articleScrollRef = useRef<HTMLDivElement | null>(null);
  const lastProgressRef = useRef(-1);
  const activeSectionIdRef = useRef<string | null>(null);
  const sectionMarkerRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    const timer = window.setTimeout(() => setCardsLoaded(true), 460);
    return () => window.clearTimeout(timer);
  }, []);

  const visibleArticles = useMemo(() => {
    const filtered =
      selectedFilter === 'all'
        ? ARTICLES
        : ARTICLES.filter((article) => article.category.toLowerCase() === selectedFilter);

    return filtered
      .map((article, index) => ({ article, index }))
      .sort(
        (left, right) =>
          (left.article.sortOrder ?? left.index) - (right.article.sortOrder ?? right.index),
      )
      .map(({ article }) => article);
  }, [selectedFilter]);

  const columns = useMemo(
    () => [
      visibleArticles.filter((_, index) => index % 2 === 0),
      visibleArticles.filter((_, index) => index % 2 === 1),
    ],
    [visibleArticles],
  );

  const selectedArticle = useMemo(
    () => ARTICLES.find((article) => article.id === selectedArticleId) ?? null,
    [selectedArticleId],
  );
  const formatNarrative = (text: string) => formatMicrocopy(translateContent(text, language), { keepWidow: true });
  const formatUi = (text: string) => formatMicrocopy(translateUiToken(text, language), { keepWidow: false });

  const relatedArticles = useMemo(() => {
    if (!selectedArticle) return [];

    const selectedIndex = ARTICLES.findIndex((article) => article.id === selectedArticle.id);
    const seen = new Set<string>([selectedArticle.id]);
    const picked: ArticleData[] = [];

    for (const id of CURATED_RELATED_ARTICLES[selectedArticle.id] ?? []) {
      const article = ARTICLES.find((candidate) => candidate.id === id);
      if (!article || seen.has(article.id)) continue;
      seen.add(article.id);
      picked.push(article);
    }

    const fallback = ARTICLES
      .filter((article) => !seen.has(article.id))
      .map((article, index) => ({
        article,
        score:
          (article.category === selectedArticle.category ? 8 : 0)
          + (article.mode === selectedArticle.mode ? 3 : 0)
          + Math.max(0, 4 - Math.abs(index - selectedIndex)),
      }))
      .sort((left, right) => right.score - left.score || left.article.delay - right.article.delay)
      .map((entry) => entry.article);

    return [...picked, ...fallback].slice(0, 2);
  }, [selectedArticle]);

  const articleReferences = selectedArticle
    ? selectedArticle.references && selectedArticle.references.length > 0
      ? selectedArticle.references
      : [
          {
            title: selectedArticle.sourceTitle,
            publisher: selectedArticle.sourcePublisher,
            url: selectedArticle.sourceUrl,
          },
        ]
    : [];

  const sectionsByBlock = useMemo(() => {
    const map = new Map<number, ArticleSection[]>();
    if (!selectedArticle) return map;

    for (const section of selectedArticle.sections) {
      const list = map.get(section.startBlock) ?? [];
      list.push(section);
      map.set(section.startBlock, list);
    }

    return map;
  }, [selectedArticle]);

  const updateActiveSectionFromRoot = (root: HTMLDivElement | null) => {
    if (!selectedArticle || !root) return;

    const anchor = root.scrollTop + 180;
    let nextSectionId = selectedArticle.sections[0]?.id ?? null;

    for (const section of selectedArticle.sections) {
      const marker = sectionMarkerRefs.current[section.id];
      if (!marker) continue;
      if (marker.offsetTop <= anchor) nextSectionId = section.id;
    }

    if (nextSectionId !== activeSectionIdRef.current) {
      activeSectionIdRef.current = nextSectionId;
      setActiveSectionId(nextSectionId);
    }
  };

  const updateScrollProgressFromRoot = (root: HTMLDivElement | null) => {
    if (!root) {
      if (lastProgressRef.current !== 0) {
        lastProgressRef.current = 0;
        setScrollProgress(0);
      }
      return;
    }

    const maxScroll = root.scrollHeight - root.clientHeight;
    const nextProgress =
      maxScroll <= 1 ? 1 : Math.min(1, Math.max(0, root.scrollTop / Math.max(1, maxScroll)));

    if (Math.abs(nextProgress - lastProgressRef.current) > 0.002) {
      lastProgressRef.current = nextProgress;
      setScrollProgress(nextProgress);
    }

    updateActiveSectionFromRoot(root);
  };

  useEffect(() => {
    if (!selectedArticle) {
      setScrollProgress(0);
      lastProgressRef.current = 0;
      activeSectionIdRef.current = null;
      setActiveSectionId(null);
      sectionMarkerRefs.current = {};
      return;
    }

    const firstSectionId = selectedArticle.sections[0]?.id ?? null;
    activeSectionIdRef.current = firstSectionId;
    setActiveSectionId(firstSectionId);
    sectionMarkerRefs.current = {};

    const root = articleScrollRef.current;
    if (!root) return;
    const updateProgress = () => updateScrollProgressFromRoot(root);

    updateProgress();

    const timeoutA = window.setTimeout(updateProgress, 90);
    const timeoutB = window.setTimeout(updateProgress, 260);
    const timeoutC = window.setTimeout(updateProgress, 520);
    const resizeHandler = () => updateProgress();
    window.addEventListener('resize', resizeHandler);

    return () => {
      window.removeEventListener('resize', resizeHandler);
      window.clearTimeout(timeoutA);
      window.clearTimeout(timeoutB);
      window.clearTimeout(timeoutC);
    };
  }, [selectedArticle?.id]);

  useEffect(() => {
    if (!selectedArticle) return;
    const root = articleScrollRef.current;
    if (!root) return;
    root.scrollTo({ top: 0, behavior: 'auto' });
    lastProgressRef.current = 0;
    setScrollProgress(0);
    window.requestAnimationFrame(() => updateScrollProgressFromRoot(root));
  }, [selectedArticle?.id]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (showDropdown) {
        setShowDropdown(false);
        return;
      }
      if (selectedArticleId) setSelectedArticleId(null);
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showDropdown, selectedArticleId]);

  useEffect(() => {
    if (!selectedArticleId) return;
    setShowDropdown(false);
  }, [selectedArticleId]);

  const totalReadMinutes = selectedArticle ? getArticleReadMinutes(selectedArticle) : 0;
  const remainingMinutes = selectedArticle
    ? Math.max(0, Math.ceil(totalReadMinutes * (1 - scrollProgress)))
    : 0;

  const scrollToSection = (sectionId: string) => {
    const root = articleScrollRef.current;
    const marker = sectionMarkerRefs.current[sectionId];
    if (!root || !marker) return;
    const targetTop = Math.max(0, marker.offsetTop - 120);
    root.scrollTo({ top: targetTop, behavior: 'smooth' });
  };

  const FilterButton = ({ id, label }: { id: ArchiveFilter; label: string }) => (
    <button
      type="button"
      className="relative h-[37px] rounded-squircle-md cursor-pointer flex items-center justify-center px-[13px]"
      style={{
        minWidth: id === 'all' ? '48px' : '92px',
        backgroundColor:
          selectedFilter === id
            ? 'var(--accent-strong-bg)'
            : 'var(--panel-soft-bg)',
        border:
          selectedFilter === id
            ? '1px solid var(--accent-strong-border)'
            : '1px solid var(--surface-border-strong)',
        color: selectedFilter === id ? 'var(--color-accent)' : 'var(--color-text-soft)',
        transition: 'all 0.3s cubic-bezier(0.22, 1, 0.36, 1)',
      }}
      onClick={() => setSelectedFilter(id)}
      onMouseEnter={(event) => {
        if (selectedFilter === id) return;
        event.currentTarget.style.backgroundColor = 'var(--accent-soft-bg)';
        event.currentTarget.style.borderColor = 'var(--accent-soft-border)';
        event.currentTarget.style.color = 'var(--color-accent)';
      }}
      onMouseLeave={(event) => {
        if (selectedFilter === id) return;
        event.currentTarget.style.backgroundColor = 'var(--panel-soft-bg)';
        event.currentTarget.style.borderColor = 'var(--surface-border-strong)';
        event.currentTarget.style.color = 'var(--color-text-soft)';
      }}
    >
      <div className="type-ui-lg flex flex-col justify-center leading-[0] not-italic">
        <p className="leading-[28.777px]">{formatUi(label)}</p>
      </div>
    </button>
  );

  const ArticleCard = ({ article, delay }: { article: ArticleData; delay: number }) => {
    const [isHovered, setIsHovered] = useState(false);
    const readMinutes = getArticleReadMinutes(article);

    return (
      <motion.div
        className="relative w-full"
        initial={!cardsLoaded ? { opacity: 0, y: 12 } : false}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.42, delay: cardsLoaded ? 0 : delay, ease: [0.22, 1, 0.36, 1] }}
      >
        <motion.button
          type="button"
          onClick={() => setSelectedArticleId(article.id)}
          className="w-full text-left"
          onHoverStart={() => setIsHovered(true)}
          onHoverEnd={() => setIsHovered(false)}
          whileHover={{ y: -3 }}
          whileTap={{ scale: 0.998, y: -1 }}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
        >
          <div
            className="relative rounded-squircle-md overflow-hidden"
              style={{
                border: isHovered
                  ? '1px solid var(--accent-soft-border)'
                  : '1px solid var(--surface-border-strong)',
                boxShadow: isHovered
                  ? 'var(--shadow-elevated)'
                  : 'var(--shadow-floating)',
                transition: 'border-color 0.28s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.28s cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            >
            <ArchiveImage
              alt={`${article.title} cover`}
              src={article.cover.src}
              fallbackSrc={FALLBACK_IMAGE}
              className="w-full pointer-events-none"
              style={{
                display: 'block',
                width: '100%',
                height: 'auto',
                transform: isHovered
                  ? `scale(${((article.cover.cardScale ?? 1) * 1.035).toFixed(4)})`
                  : `scale(${article.cover.cardScale ?? 1})`,
                filter: isHovered
                  ? article.cover.cardHoverFilter ?? 'brightness(1.04) saturate(1.04) contrast(1.06)'
                  : article.cover.cardFilter ?? 'brightness(0.9) saturate(0.96) contrast(1.02)',
                transition: 'transform 0.42s cubic-bezier(0.22, 1, 0.36, 1), filter 0.34s cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            />
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background: isHovered
                  ? 'linear-gradient(180deg, rgba(8,8,8,0.02) 0%, rgba(8,8,8,0.06) 52%, rgba(8,8,8,0.1) 100%)'
                  : 'linear-gradient(180deg, rgba(8,8,8,0.04) 0%, rgba(8,8,8,0.1) 52%, rgba(8,8,8,0.15) 100%)',
                transition: 'background 0.3s cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            />
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background: 'radial-gradient(110% 90% at 50% 18%, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0.06) 34%, rgba(255,255,255,0.0) 72%)',
                opacity: isHovered ? 0.6 : 0.28,
                transition: 'opacity 0.3s cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            />
          </div>

          <div className="mt-[12px] w-full">
            <ArticleMeta category={article.category} readMinutes={readMinutes} compact language={language} />
          </div>

          <p
            className="type-heading-lg mt-[8px]"
            style={{
              color: isHovered ? 'var(--color-accent)' : 'var(--color-text-strong)',
              transition: 'color 0.28s cubic-bezier(0.22, 1, 0.36, 1)',
              maxWidth: 'none',
            }}
          >
            <HoverJitterHeading text={formatNarrative(article.title)} intensity={0.82} />
          </p>

          <p
            className="type-body-sm type-flow measure-reading mt-[10px]"
            style={{
              color: 'var(--color-text-soft)',
              display: '-webkit-box',
              WebkitLineClamp: 3,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
              maxWidth: 'none',
            }}
          >
            {formatNarrative(article.summary)}
          </p>

        </motion.button>
      </motion.div>
    );
  };

  const RelatedArticlePanel = ({ article }: { article: ArticleData }) => {
    const [isHovered, setIsHovered] = useState(false);
    const readMinutes = getArticleReadMinutes(article);

    return (
      <motion.button
        type="button"
        onClick={() => setSelectedArticleId(article.id)}
        className="w-full h-full text-left"
        onHoverStart={() => setIsHovered(true)}
        onHoverEnd={() => setIsHovered(false)}
        whileTap={{ scale: 0.996 }}
        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
        style={{
          background: 'transparent',
        }}
      >
        <div className="flex h-full flex-col gap-[14px] py-[4px]">
          <div
            className="overflow-hidden rounded-squircle-sm"
            style={{
              aspectRatio: '5 / 4',
              backgroundColor: 'var(--panel-subtle-bg)',
            }}
          >
            <ArchiveImage
              alt={`${article.title} cover`}
              src={article.cover.src}
              fallbackSrc={FALLBACK_IMAGE}
              className="w-full pointer-events-none"
              style={{
                display: 'block',
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                objectPosition: article.cover.position || 'center center',
                transform: isHovered ? 'scale(1.012)' : 'scale(1)',
                filter: isHovered
                  ? 'brightness(1.01) saturate(1.01)'
                  : 'brightness(0.95) saturate(0.98)',
                transition: 'transform 0.28s cubic-bezier(0.22, 1, 0.36, 1), filter 0.22s cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            />
          </div>

          <div className="flex min-h-[150px] flex-col">
            <div className="mb-[10px]">
              <ArticleMeta category={article.category} readMinutes={readMinutes} compact language={language} />
            </div>
            <p
              className="type-heading-md"
              style={{
                color: isHovered ? 'var(--color-accent)' : 'var(--color-text-strong)',
                lineHeight: 1.04,
                maxWidth: 'none',
                transition: 'color 0.24s cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            >
              <HoverJitterHeading text={formatNarrative(article.title)} intensity={0.76} />
            </p>

            <p
              className="type-body-sm type-flow mt-[10px]"
              style={{
                color: 'var(--color-text-soft)',
                maxWidth: 'none',
                display: '-webkit-box',
                WebkitLineClamp: 4,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden',
                lineHeight: 1.52,
              }}
            >
              {formatNarrative(article.summary)}
            </p>

            <div className="mt-auto flex items-end justify-between gap-[12px] pt-[14px]">
              <p
                className="type-caption"
                style={{
                  color: 'var(--color-text-faint)',
                  letterSpacing: '0.016em',
                }}
              >
                {formatUi('continue with')}
              </p>
              <p
                className="type-caption"
                style={{
                  color: isHovered ? 'var(--color-accent)' : 'var(--color-text-faint)',
                  transition: 'color 0.24s cubic-bezier(0.22, 1, 0.36, 1)',
                }}
              >
                {formatUi('read next \u2197')}
              </p>
            </div>
          </div>
        </div>
      </motion.button>
    );
  };

  const ReferenceOpenListRow = ({
    reference,
    isLast,
  }: {
    reference: ArticleReference;
    isLast: boolean;
  }) => {
    const [isHovered, setIsHovered] = useState(false);

    const rowContent = (
      <>
        <p
          className="editorial-note"
          style={{
            color: isHovered ? 'var(--color-accent)' : 'var(--color-text-faint)',
            marginBottom: '4px',
            opacity: isHovered ? 0.74 : 1,
          }}
        >
          {formatNarrative(reference.publisher)}
        </p>
        <p
          className="type-body-sm type-flow"
          style={{
            color: isHovered ? 'var(--color-accent)' : 'var(--color-text-soft)',
            lineHeight: 1.56,
            maxWidth: 'none',
          }}
        >
          {formatNarrative(reference.title)}
          {reference.url ? (
            <>
              {' '}
              <span
                style={{
                  color: 'var(--color-accent)',
                }}
              >
                {formatUi('read source \u2197')}
              </span>
            </>
          ) : null}
        </p>
      </>
    );

    const rowStyle: CSSProperties = {
      display: 'block',
      padding: '10px 6px 12px 0',
      textDecoration: 'none',
      cursor: reference.url ? 'pointer' : 'default',
      borderBottom: isLast ? 'none' : `1px solid ${isHovered ? 'var(--color-accent-border)' : 'var(--surface-border-soft)'}`,
    };

    if (reference.url) {
      return (
        <a
          href={reference.url}
          target="_blank"
          rel="noreferrer noopener"
          aria-label={`${reference.publisher}: ${reference.title}`}
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => setIsHovered(false)}
          onFocus={() => setIsHovered(true)}
          onBlur={() => setIsHovered(false)}
          style={rowStyle}
        >
          {rowContent}
        </a>
      );
    }

    return (
      <div style={rowStyle}>
        {rowContent}
      </div>
    );
  };

  const renderStoryBlock = (block: StoryBlock, index: number, article: ArticleData) => {
    const modeTheme = MODE_THEME[article.mode];

    if (block.kind === 'paragraph') {
      const toneClass =
        block.tone === 'lead'
          ? 'editorial-lead'
          : block.tone === 'dense'
            ? 'type-body-sm'
            : 'type-body';

      return (
        <p
          key={`paragraph-${index}`}
          className={`${toneClass} type-flow measure-reading`}
          style={block.tone === 'lead' ? ARTICLE_LEAD_STYLE : block.tone === 'dense' ? ARTICLE_DENSE_STYLE : ARTICLE_BODY_STYLE}
        >
          {formatNarrative(block.text)}
        </p>
      );
    }

    if (block.kind === 'image') {
      const imageFrame = (
        <div
          className="rounded-squircle-md overflow-hidden"
          style={{ border: '1px solid var(--surface-border-strong)' }}
        >
          <ArchiveImage
            alt={block.image.caption}
            src={block.image.src}
            fallbackSrc={FALLBACK_IMAGE}
            className="w-full pointer-events-none"
            style={{
              display: 'block',
              width: '100%',
              height: 'auto',
            }}
          />
        </div>
      );

      return (
        <figure key={`image-${index}`} className="space-y-[9px]">
          {block.image.linkUrl ? (
            <a
              href={block.image.linkUrl}
              target="_blank"
              rel="noreferrer noopener"
              aria-label={`Open source for ${block.image.caption}`}
              style={{ display: 'block' }}
            >
              {imageFrame}
            </a>
          ) : (
            imageFrame
          )}
          <figcaption
            className="type-caption type-flow"
            style={ARTICLE_CAPTION_STYLE}
          >
            {formatNarrative(block.image.caption)}
            {block.image.credit ? ` \u00b7 ${formatNarrative(block.image.credit)}` : ''}
            {block.image.linkUrl ? (
              <>
                {' '}
                <a
                  href={block.image.linkUrl}
                  target="_blank"
                  rel="noreferrer noopener"
                  style={{
                    color: 'var(--color-accent)',
                    textDecoration: 'none',
                  }}
                >
                  {formatUi('view source \u2197')}
                </a>
              </>
            ) : null}
          </figcaption>
        </figure>
      );
    }

    if (block.kind === 'quote') {
      return (
        <figure
          key={`quote-${index}`}
          className="md:grid md:grid-cols-[144px_minmax(0,1fr)] md:gap-[24px] items-start py-[2px]"
          style={{
            paddingTop: '10px',
            paddingBottom: '10px',
          }}
        >
          <div className="pt-[4px]">
            <p
              className="editorial-note"
              style={{
                ...ARTICLE_ASIDE_LABEL_STYLE,
                color: 'var(--color-text-faint)',
              }}
            >
              {formatUi('editorial note')}
            </p>
            <p
              className="type-caption mt-[5px]"
              style={{
                color: 'var(--color-accent)',
              }}
            >
              {formatUi('quoted fragment')}
            </p>
          </div>
          <div
            className="rounded-squircle-sm px-[18px] py-[16px]"
            style={{
              backgroundColor: 'var(--panel-subtle-bg)',
              border: '1px solid var(--surface-border-soft)',
              boxShadow: 'inset 0 1px 0 oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.24)',
            }}
          >
            <blockquote
              className="type-body-lg type-flow"
              style={{
                color: 'var(--color-text-strong)',
                maxWidth: '42ch',
                lineHeight: 1.44,
              }}
            >
              {formatNarrative(block.text)}
            </blockquote>
            <figcaption
              className="type-caption mt-[10px]"
              style={{
                color: 'var(--color-text-muted)',
              }}
            >
              \u2014 {formatNarrative(block.credit)}
            </figcaption>
          </div>
        </figure>
      );
    }

    if (block.kind === 'qa') {
      return (
        <div
          key={`qa-${index}`}
          className="pt-[12px] measure-reading"
          style={{
            borderTop: `1px solid ${modeTheme.panelBorder}`,
          }}
        >
          <p
            className="type-ui"
            style={{
              color: 'var(--color-text-muted)',
              marginBottom: '6px',
            }}
          >
            {formatUi('question')}
          </p>
          <p
            className="type-heading-sm type-flow measure-reading"
            style={{
              color: 'var(--color-text-strong)',
            }}
          >
            {formatNarrative(block.question)}
          </p>
          <p
            className="type-body type-flow measure-reading mt-[8px]"
            style={ARTICLE_BODY_STYLE}
          >
            {formatNarrative(block.answer)}
          </p>
        </div>
      );
    }

    if (block.kind === 'triptych') {
      return (
        <div
          key={`triptych-${index}`}
          className="grid gap-[10px] md:grid-cols-3"
        >
          {block.images.map((image, imageIndex) => {
            const imageFrame = (
              <div
                className="rounded-squircle-md overflow-hidden"
                style={{
                  border: '1px solid var(--surface-border-strong)',
                  backgroundColor: 'var(--panel-shell-bg)',
                  aspectRatio: '22 / 15',
                }}
              >
                <ArchiveImage
                  alt={image.caption}
                  src={image.src}
                  fallbackSrc={FALLBACK_IMAGE}
                  className="w-full h-full pointer-events-none"
                  style={{
                    display: 'block',
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                  }}
                />
              </div>
            );

            return (
              <figure
                key={`triptych-item-${index}-${imageIndex}`}
                className="space-y-[9px]"
              >
                {image.linkUrl ? (
                  <a
                    href={image.linkUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    aria-label={`Open source for ${image.caption}`}
                    style={{ display: 'block' }}
                  >
                    {imageFrame}
                  </a>
                ) : (
                  imageFrame
                )}
                <figcaption
                  className="type-caption type-flow"
                  style={ARTICLE_CAPTION_STYLE}
                >
                  {formatNarrative(image.caption)}
                  {image.credit ? ` \u00b7 ${formatNarrative(image.credit)}` : ''}
                  {image.linkUrl ? (
                    <>
                      {' '}
                      <a
                        href={image.linkUrl}
                        target="_blank"
                        rel="noreferrer noopener"
                        style={{
                          color: 'var(--color-accent)',
                          textDecoration: 'none',
                        }}
                      >
                        {formatUi('view source \u2197')}
                      </a>
                    </>
                  ) : null}
                </figcaption>
              </figure>
            );
          })}
        </div>
      );
    }

    return (
      <div key={`pair-${index}`} className="grid grid-cols-2 gap-[10px]">
        <figure className="space-y-[9px]">
          {block.left.linkUrl ? (
            <a
              href={block.left.linkUrl}
              target="_blank"
              rel="noreferrer noopener"
              aria-label={`Open source for ${block.left.caption}`}
              style={{ display: 'block' }}
            >
              <div
                className="rounded-squircle-md overflow-hidden"
                style={{ border: '1px solid var(--surface-border-strong)' }}
              >
                <ArchiveImage
                  alt={block.left.caption}
                  src={block.left.src}
                  fallbackSrc={FALLBACK_IMAGE}
                  className="w-full pointer-events-none"
                  style={{
                    display: 'block',
                    width: '100%',
                    height: 'auto',
                  }}
                />
              </div>
            </a>
          ) : (
            <div
              className="rounded-squircle-md overflow-hidden"
              style={{ border: '1px solid var(--surface-border-strong)' }}
            >
              <ArchiveImage
                alt={block.left.caption}
                src={block.left.src}
                fallbackSrc={FALLBACK_IMAGE}
                className="w-full pointer-events-none"
                style={{
                  display: 'block',
                  width: '100%',
                  height: 'auto',
                }}
              />
            </div>
          )}
          <figcaption
            className="type-caption type-flow"
            style={ARTICLE_CAPTION_STYLE}
          >
            {formatNarrative(block.left.caption)}
            {block.left.credit ? ` \u00b7 ${formatNarrative(block.left.credit)}` : ''}
            {block.left.linkUrl ? (
              <>
                {' '}
                <a
                  href={block.left.linkUrl}
                  target="_blank"
                  rel="noreferrer noopener"
                  style={{
                    color: 'var(--color-accent)',
                    textDecoration: 'none',
                  }}
                >
                  {formatUi('view source \u2197')}
                </a>
              </>
            ) : null}
          </figcaption>
        </figure>
        <figure className="space-y-[9px]">
          {block.right.linkUrl ? (
            <a
              href={block.right.linkUrl}
              target="_blank"
              rel="noreferrer noopener"
              aria-label={`Open source for ${block.right.caption}`}
              style={{ display: 'block' }}
            >
              <div
                className="rounded-squircle-md overflow-hidden"
                style={{ border: '1px solid var(--surface-border-strong)' }}
              >
                <ArchiveImage
                  alt={block.right.caption}
                  src={block.right.src}
                  fallbackSrc={FALLBACK_IMAGE}
                  className="w-full pointer-events-none"
                  style={{
                    display: 'block',
                    width: '100%',
                    height: 'auto',
                  }}
                />
              </div>
            </a>
          ) : (
            <div
              className="rounded-squircle-md overflow-hidden"
              style={{ border: '1px solid var(--surface-border-strong)' }}
            >
              <ArchiveImage
                alt={block.right.caption}
                src={block.right.src}
                fallbackSrc={FALLBACK_IMAGE}
                className="w-full pointer-events-none"
                style={{
                  display: 'block',
                  width: '100%',
                  height: 'auto',
                }}
              />
            </div>
          )}
          <figcaption
            className="type-caption type-flow"
            style={ARTICLE_CAPTION_STYLE}
          >
            {formatNarrative(block.right.caption)}
            {block.right.credit ? ` \u00b7 ${formatNarrative(block.right.credit)}` : ''}
            {block.right.linkUrl ? (
              <>
                {' '}
                <a
                  href={block.right.linkUrl}
                  target="_blank"
                  rel="noreferrer noopener"
                  style={{
                    color: 'var(--color-accent)',
                    textDecoration: 'none',
                  }}
                >
                  {formatUi('view source \u2197')}
                </a>
              </>
            ) : null}
          </figcaption>
        </figure>
      </div>
    );
  };

  return (
    <div
      className="relative size-full rounded-squircle-xl overflow-y-auto"
      style={{
        backgroundColor: 'var(--color-panel-bg)',
        backdropFilter: 'var(--surface-elevated-filter)',
        WebkitBackdropFilter: 'var(--surface-elevated-filter)',
        border: '1px solid var(--surface-border-soft)',
      }}
    >
      {!selectedArticle && (
        <div className="absolute left-1/2 top-[15px] -translate-x-1/2 flex items-center gap-[4px] z-10">
          <FilterButton id="all" label="all" />
          <div className="flex items-center gap-[4px]">
            <FilterButton id="control" label="control" />
            <FilterButton id="spontaneity" label="spontaneity" />
            <FilterButton id="symbiosis" label="symbiosis" />
          </div>
        </div>
      )}

      <AnimatePresence mode="wait" initial={false}>
        {!selectedArticle ? (
          <motion.div
            key="archive-list"
            className="absolute left-[15px] top-[75px] right-[15px] pb-[60px]"
            initial={{ opacity: 0, y: 10, scale: 0.995 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.995 }}
            transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="grid grid-cols-2 gap-[14px] items-start">
              {columns.map((column, columnIndex) => (
                <div key={`archive-col-${columnIndex}`} className="flex flex-col gap-[14px]">
                  {column.map((article) => (
                    <ArticleCard key={article.id} article={article} delay={article.delay} />
                  ))}
                </div>
              ))}
            </div>
          </motion.div>
        ) : (
          <motion.div
            key={`article-${selectedArticle.id}`}
            className="absolute left-[15px] top-[15px] right-[15px] bottom-[15px]"
            initial={{ opacity: 0, y: 14, scale: 0.992 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.992 }}
            transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
          >
            <div
              ref={articleScrollRef}
              className="archive-article-scroll h-full overflow-y-auto pt-[12px] rounded-squircle-lg px-[14px] pb-[24px]"
              onScroll={(event) => updateScrollProgressFromRoot(event.currentTarget)}
              style={{
                backgroundColor: 'var(--panel-subtle-bg)',
                border: '1px solid var(--surface-border-soft)',
              }}
            >
              <div
                className="sticky top-[0px] z-[4] rounded-squircle-sm p-[9px] mb-[12px]"
              style={{
                background:
                    'linear-gradient(180deg, var(--panel-shell-bg) 0%, var(--panel-shell-strong-bg) 100%)',
                backdropFilter: 'var(--surface-base-filter)',
                WebkitBackdropFilter: 'var(--surface-base-filter)',
                border: '1px solid var(--surface-border-soft)',
                }}
              >
                <div className="flex items-center justify-between gap-[12px] px-[2px]">
                  <button
                    type="button"
                    aria-label="Back to archive"
                    className="type-caption flex items-center cursor-pointer"
                    style={{
                      color: 'var(--color-text-soft)',
                      transition: 'color 0.24s cubic-bezier(0.22, 1, 0.36, 1)',
                    }}
                    onClick={() => setSelectedArticleId(null)}
                    onMouseEnter={(event) => {
                      event.currentTarget.style.color = 'var(--color-accent)';
                    }}
                    onMouseLeave={(event) => {
                      event.currentTarget.style.color = 'var(--color-text-soft)';
                    }}
                  >
                    {formatUi('\u2190 back to articles')}
                  </button>

                  <div className="flex items-center gap-[6px]">
                    <p
                      className="type-caption"
                      style={{
                        color: 'var(--color-text-muted)',
                      }}
                    >
                      {formatUi(`${totalReadMinutes} min read`)}
                    </p>
                    <p
                      className="type-caption"
                      aria-hidden="true"
                      style={{
                        color: 'var(--color-text-faint)',
                      }}
                    >
                      /
                    </p>
                    <p
                      className="type-caption"
                      style={{
                        color: 'var(--color-accent)',
                      }}
                    >
                      {remainingMinutes === 0 ? formatUi('done') : formatUi(`~${remainingMinutes} min left`)}
                    </p>
                  </div>
                </div>
                <div
                  className="mt-[9px] h-[2px] overflow-hidden rounded-full"
                  style={{ backgroundColor: 'var(--panel-hover-strong-bg)' }}
                >
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.max(0, Math.min(100, scrollProgress * 100))}%`,
                      backgroundColor:
                        'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.85)',
                      transition: 'width 0.16s ease-out',
                    }}
                  />
                </div>
              </div>

              <div className="w-full">
                <div className="space-y-[12px]">
                  {selectedArticle.hero.linkUrl ? (
                    <a
                      href={selectedArticle.hero.linkUrl}
                      target="_blank"
                      rel="noreferrer noopener"
                      aria-label={`Open source for ${selectedArticle.title}`}
                      style={{ display: 'block' }}
                    >
                      <div
                        className="rounded-squircle-md overflow-hidden"
                        style={{
                          border: selectedArticle.hero.frameless
                            ? 'none'
                            : '1px solid var(--surface-border-strong)',
                        }}
                      >
                        <ArchiveImage
                          alt={`${selectedArticle.title} hero`}
                          src={selectedArticle.hero.src}
                          fallbackSrc={FALLBACK_IMAGE}
                          className="w-full pointer-events-none"
                          style={{
                            display: 'block',
                            height: 'clamp(384px, 48vw, 560px)',
                            width: '100%',
                            objectFit: 'cover',
                            objectPosition: selectedArticle.hero.position || 'center center',
                            transform: selectedArticle.hero.scale
                              ? `scale(${selectedArticle.hero.scale})`
                              : undefined,
                            transformOrigin: 'center center',
                          }}
                        />
                      </div>
                    </a>
                  ) : (
                    <div
                      className="rounded-squircle-md overflow-hidden"
                      style={{
                        border: selectedArticle.hero.frameless
                          ? 'none'
                          : '1px solid var(--surface-border-strong)',
                      }}
                    >
                      <ArchiveImage
                        alt={`${selectedArticle.title} hero`}
                        src={selectedArticle.hero.src}
                        fallbackSrc={FALLBACK_IMAGE}
                        className="w-full pointer-events-none"
                        style={{
                          display: 'block',
                          height: 'clamp(384px, 48vw, 560px)',
                          width: '100%',
                          objectFit: 'cover',
                          objectPosition: selectedArticle.hero.position || 'center center',
                          transform: selectedArticle.hero.scale
                            ? `scale(${selectedArticle.hero.scale})`
                            : undefined,
                          transformOrigin: 'center center',
                        }}
                      />
                    </div>
                  )}
                </div>

                <div className="max-w-[1180px] mx-auto">
                  <div className="mt-[20px] md:grid md:grid-cols-[144px_minmax(0,1fr)] md:gap-[24px] items-start">
                    <p
                      className="editorial-note hidden md:block pt-[2px]"
                      style={ARTICLE_ASIDE_LABEL_STYLE}
                    >
                      {formatUi('image note')}
                    </p>
                    <figcaption
                      className="type-caption type-flow"
                      style={{
                        ...ARTICLE_CAPTION_STYLE,
                        maxWidth: '64ch',
                      }}
                    >
                      {formatNarrative(selectedArticle.hero.caption)}
                      {selectedArticle.hero.credit ? ` \u00b7 ${formatNarrative(selectedArticle.hero.credit)}` : ''}
                      {selectedArticle.hero.linkUrl ? (
                        <>
                          {' '}
                          <a
                            href={selectedArticle.hero.linkUrl}
                            target="_blank"
                            rel="noreferrer noopener"
                            style={{
                              color: 'var(--color-accent)',
                              textDecoration: 'none',
                            }}
                          >
                            {formatUi('view source \u2197')}
                          </a>
                        </>
                      ) : null}
                    </figcaption>
                  </div>

                  <header
                    className="mt-[38px] pb-[26px] md:grid md:grid-cols-[144px_minmax(0,1fr)] md:gap-[24px]"
                    style={{ borderBottom: '1px solid var(--surface-border-soft)' }}
                  >
                    <div className="hidden md:block pt-[6px]">
                      <ArticleMeta category={selectedArticle.category} readMinutes={totalReadMinutes} language={language} />
                    </div>

                    <div>
                      <div className="md:hidden">
                        <ArticleMeta category={selectedArticle.category} readMinutes={totalReadMinutes} language={language} />
                      </div>

                      <p
                        className="type-heading-xl mt-[14px] md:mt-0"
                        style={{
                          color: 'var(--color-text-strong)',
                          maxWidth: '34ch',
                        }}
                      >
                        <HoverJitterHeading text={formatNarrative(selectedArticle.title)} intensity={0.92} />
                      </p>

                      <p
                        className="editorial-lead type-flow measure-reading mt-[20px]"
                        style={{
                          ...ARTICLE_LEAD_STYLE,
                          maxWidth: '64ch',
                        }}
                      >
                        {formatNarrative(selectedArticle.summary)}
                      </p>
                    </div>
                  </header>

                  <div
                    className="md:grid md:grid-cols-[144px_minmax(0,1fr)] md:gap-[24px]"
                    style={{ marginTop: `${selectedArticle.storyOffsetTop ?? 26}px` }}
                  >
                    <div className="hidden md:block">
                      <div className="sticky top-[86px] pt-[2px]">
                        <p
                          className="editorial-note mb-[8px]"
                          style={{
                            color: 'var(--color-text-faint)',
                          }}
                        >
                          {formatUi('sections')}
                        </p>
                        <div
                          className="space-y-[2px] pl-[10px]"
                          style={{ borderLeft: '1px solid var(--surface-border-soft)' }}
                        >
                          {selectedArticle.sections.map((section, index) => {
                            const isActive = section.id === activeSectionId;
                            return (
                              <button
                                key={section.id}
                                type="button"
                                className="w-full text-left rounded-squircle-xs px-0 py-[4px] cursor-pointer"
                                style={{
                                  backgroundColor: 'transparent',
                                  border: '1px solid transparent',
                                  transition: 'all 0.2s ease-out',
                                }}
                                onClick={() => scrollToSection(section.id)}
                              >
                                <p
                                  className="type-caption"
                                  style={{
                                    color: isActive
                                      ? 'var(--color-accent)'
                                      : 'var(--color-text-faint)',
                                  }}
                                >
                                  {formatUi(`${String(index + 1).padStart(2, '0')} ${section.label}`)}
                                </p>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    <div className="editorial-rhythm">
                      {selectedArticle.story.map((block, index) => {
                        const markerSections = sectionsByBlock.get(index) ?? [];
                        return (
                          <Fragment key={`story-fragment-${index}`}>
                            {markerSections.map((section) => (
                              <div
                                key={`section-marker-${section.id}`}
                                ref={(node) => {
                                  sectionMarkerRefs.current[section.id] = node;
                                }}
                                style={{
                                  height: '1px',
                                  opacity: 0,
                                  pointerEvents: 'none',
                                }}
                              />
                            ))}
                            {renderStoryBlock(block, index, selectedArticle)}
                          </Fragment>
                        );
                      })}
                    </div>
                  </div>
                  <div className="mt-[42px] md:grid md:grid-cols-[144px_minmax(0,1fr)] md:gap-[24px]">
                    <div className="hidden md:block" />
                    <div>
                        <div
                          className="mb-[14px] flex items-center gap-[12px]"
                        >
                        <p
                          className="editorial-note"
                          style={{
                            color: 'var(--color-text-faint)',
                          }}
                        >
                          {formatUi('reference')}
                        </p>
                          <div
                            aria-hidden="true"
                            style={{
                              flex: 1,
                              height: '1px',
                              background: 'linear-gradient(90deg, var(--surface-border-strong) 0%, transparent 100%)',
                            }}
                          />
                        </div>
                        <div>
                          {articleReferences.map((reference, referenceIndex) => (
                            <ReferenceOpenListRow
                              key={`${selectedArticle.id}-reference-list-${referenceIndex}`}
                              reference={reference}
                              isLast={referenceIndex === articleReferences.length - 1}
                            />
                          ))}
                        </div>
                    </div>
                  </div>

                  {relatedArticles.length > 0 ? (
                    <div className="mt-[20px] md:grid md:grid-cols-[144px_minmax(0,1fr)] md:gap-[24px]">
                      <div className="hidden md:block" />
                      <div>
                        <div
                          className="mb-[16px] flex items-center gap-[12px]"
                        >
                          <p
                            className="editorial-note"
                            style={{
                              color: 'var(--color-text-faint)',
                            }}
                          >
                            {formatUi('read more')}
                          </p>
                          <div
                            aria-hidden="true"
                            style={{
                              flex: 1,
                              height: '1px',
                              background: 'linear-gradient(90deg, var(--surface-border-strong) 0%, transparent 100%)',
                            }}
                          />
                        </div>
                        <div
                          className="grid gap-[18px] md:grid-cols-2 md:gap-[20px]"
                        >
                          {relatedArticles.map((article, articleIndex) => (
                            <div
                              key={`${selectedArticle.id}-related-${article.id}`}
                              className={articleIndex > 0 ? 'pt-[18px] border-t md:pt-0 md:border-t-0' : ''}
                              style={{
                                borderColor: articleIndex > 0 ? 'var(--surface-border-soft)' : undefined,
                                paddingLeft: articleIndex === 1 ? '20px' : undefined,
                                borderLeft: articleIndex === 1 ? '1px solid var(--surface-border-soft)' : undefined,
                              }}
                            >
                              <div className="h-full">
                                <RelatedArticlePanel article={article} />
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {!selectedArticle && (
        <div className="absolute right-[16px] top-[15px] z-20">
          <div className="relative">
            <button
              type="button"
              aria-label={language === 'ru' ? '\u041e\u0442\u043a\u0440\u044b\u0442\u044c \u043c\u0435\u043d\u044e \u0430\u0440\u0445\u0438\u0432\u0430' : 'Open archive menu'}
              aria-expanded={showDropdown}
              aria-haspopup="true"
              className="type-ui-lg h-[37px] rounded-squircle-md px-[7px] flex items-center cursor-pointer"
              style={{
                backgroundColor: showDropdown
                  ? 'var(--accent-soft-bg)'
                  : 'var(--panel-soft-bg)',
                border: showDropdown
                  ? '1px solid var(--accent-soft-border)'
                  : '1px solid var(--surface-border-strong)',
                color: showDropdown ? 'var(--color-accent)' : 'var(--color-text-soft)',
                transition: 'all 0.28s cubic-bezier(0.22, 1, 0.36, 1)',
              }}
              onClick={(event) => {
                event.stopPropagation();
                setShowDropdown((prev) => !prev);
              }}
            >
              <div className="flex flex-col justify-center leading-[0] not-italic">
                <p className="leading-[28.777px]">{formatUi('articles\u2193')}</p>
              </div>
            </button>

            <AnimatePresence>
              {showDropdown && (
                <motion.div
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                  className="absolute top-[42px] right-0 rounded-squircle-md overflow-hidden min-w-[120px]"
                  style={{
                    backgroundColor: 'var(--panel-shell-bg)',
                    backdropFilter: 'var(--surface-elevated-filter)',
                    WebkitBackdropFilter: 'var(--surface-elevated-filter)',
                    border: '1px solid var(--surface-border-soft)',
                  }}
                  onClick={(event) => event.stopPropagation()}
                >
                  <button
                    type="button"
                    className="type-ui-lg w-full px-[12px] py-[8px] cursor-pointer text-left"
                    style={{
                      color: 'var(--color-text-soft)',
                      backgroundColor: 'transparent',
                      border: 'none',
                      transition: 'all 0.25s cubic-bezier(0.22, 1, 0.36, 1)',
                    }}
                    onMouseEnter={(event) => {
                      event.currentTarget.style.backgroundColor = 'var(--accent-soft-bg)';
                      event.currentTarget.style.color = 'var(--color-accent)';
                    }}
                    onMouseLeave={(event) => {
                      event.currentTarget.style.backgroundColor = 'transparent';
                      event.currentTarget.style.color = 'var(--color-text-soft)';
                    }}
                    onClick={() => setShowDropdown(false)}
                  >
                    <div className="flex flex-col justify-center leading-[0] not-italic">
                      <p className="leading-[28.777px]">{formatUi('articles')}</p>
                    </div>
                  </button>

                  <button
                    type="button"
                    className="type-ui-lg w-full px-[12px] py-[8px] cursor-pointer text-left"
                    style={{
                      color: 'var(--color-text-soft)',
                      backgroundColor: 'transparent',
                      border: 'none',
                      transition: 'all 0.25s cubic-bezier(0.22, 1, 0.36, 1)',
                    }}
                    onMouseEnter={(event) => {
                      event.currentTarget.style.backgroundColor = 'var(--accent-soft-bg)';
                      event.currentTarget.style.color = 'var(--color-accent)';
                    }}
                    onMouseLeave={(event) => {
                      event.currentTarget.style.backgroundColor = 'transparent';
                      event.currentTarget.style.color = 'var(--color-text-soft)';
                    }}
                    onClick={() => {
                      setShowDropdown(false);
                      onNavigateToIdeas();
                    }}
                  >
                    <div className="flex flex-col justify-center leading-[0] not-italic">
                      <p className="leading-[28.777px]">{formatUi('ideas')}</p>
                    </div>
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      )}

      {showDropdown && (
        <button
          type="button"
          className="fixed inset-0 z-10"
          onClick={() => setShowDropdown(false)}
          aria-label={language === 'ru' ? '\u0417\u0430\u043a\u0440\u044b\u0442\u044c \u043c\u0435\u043d\u044e \u0430\u0440\u0445\u0438\u0432\u0430' : 'Close archive menu'}
          style={{ border: 'none', backgroundColor: 'transparent' }}
        />
      )}
    </div>
  );
}
