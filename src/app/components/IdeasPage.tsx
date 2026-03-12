import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Copy, Check, ArrowUpRight } from 'lucide-react';
import imgRectangle135 from "../../assets/e1f9e603598fa5ad1f54d703528af62a778c41ac.png";
import imgRectangle136 from "../../assets/f0891cbe87eb3e7ec4b5ce3c54bd46ae9fc72910.png";
import imgRectangle137 from "../../assets/5ddd9ea39626eb6f1feb954493ef8cce25d39e85.png";
import imgRectangle138 from "../../assets/bf5d17ec61f43e336956f429fafc54beb006771f.png";
import imgRectangle139 from "../../assets/b691f6f57b077a18af259ab38c243c5bad116043.png";
import imgRectangle140 from "../../assets/7b61071f655be43e5b1b9cf0b06b2803e8f23b79.png";
import {
  BLUR_EFFECTS,
  COLOR_EFFECTS,
  WARP_EFFECTS,
  type BlurEffect,
  type ColorEffect,
  type WarpEffect,
} from '../lib/effect-catalog';
import { translateContent } from '../lib/content-copy';
import { formatMicrocopy } from '../lib/microtypography';
import { translateUiToken, type UILanguage } from '../lib/ui-copy';

type Idea = {
  id: string;
  title: string;
  prompt: string;
  objective: string;
  constraints: string[];
  outputs: string[];
  variations: string[];
  estimatedTime: string;
  category: string;
  backImage: string;
};

type ArchiveFilter = 'all' | 'control' | 'spontaneity' | 'symbiosis';
type EffectTool = 'blur' | 'warp' | 'color';
type EffectSuggestion =
  | { tool: 'blur'; effect: BlurEffect; note: string }
  | { tool: 'warp'; effect: WarpEffect; note: string }
  | { tool: 'color'; effect: ColorEffect; note: string };

const ideas: Idea[] = [
  {
    id: 'gesture-product',
    title: 'Gesture Product',
    prompt: 'Start with three random squiggles, then develop one functional product whose entire form logic follows those lines.',
    objective: 'Translate accidental gesture into controlled product geometry.',
    constraints: [
      'Use only one of the three starting lines as primary structure.',
      'No decorative elements that are not derived from the line system.',
      'Show at least one failed variant and explain the rejection.',
    ],
    outputs: ['Primary concept frame', 'Orthographic sketch set', 'Material note'],
    variations: ['Furniture object', 'Wearable object', 'Portable tool'],
    estimatedTime: '35-45 min',
    category: "Spontaneity",
    backImage: imgRectangle135
  },
  {
    id: 'time-locked-poster',
    title: 'Time-Locked Poster',
    prompt: 'Look at your watch, capture the exact time, invent an event that must happen at that exact minute, and design the poster around that time logic.',
    objective: 'Build concept and typography from a non-negotiable time constraint.',
    constraints: [
      'The captured time must become a dominant compositional feature.',
      'Explain why the event is meaningful only at that time.',
      'Use no more than two type sizes in the first composition pass.',
    ],
    outputs: ['Poster v1', 'Poster v2 with alternate hierarchy', 'Tagline and rationale'],
    variations: ['Night event', 'Transit event', 'Micro-performance'],
    estimatedTime: '30-40 min',
    category: "Symbiosis",
    backImage: imgRectangle136
  },
  {
    id: 'anti-perfect-type',
    title: 'Anti-Perfect Typeface',
    prompt: 'Design a display type concept that becomes less readable the more you over-correct and try to make it perfect.',
    objective: 'Expose tension between precision and expression in type construction.',
    constraints: [
      'Define one rule that intentionally breaks readability at high refinement.',
      'Keep uppercase and lowercase behavior visibly different.',
      'Test the type on a 3-word phrase and a 20-word paragraph.',
    ],
    outputs: ['Glyph concept sheet', 'Readability stress test', 'Rule documentation'],
    variations: ['Monospaced build', 'High-contrast serif build', 'Pixel build'],
    estimatedTime: '45-60 min',
    category: "Symbiosis",
    backImage: imgRectangle137
  },
  {
    id: 'adaptive-chair',
    title: 'Adaptive Chair',
    prompt: 'Conceptualize a chair that changes support behavior throughout the day based on posture fatigue and body movement.',
    objective: 'Design a responsive furniture behavior model instead of a static form.',
    constraints: [
      'Define three posture states and one transition trigger for each.',
      'Represent support change visually using one repeated motif.',
      'Show failure mode when the adaptation over-corrects.',
    ],
    outputs: ['Behavior state diagram', 'Key-frame renders', 'Interaction sequence notes'],
    variations: ['Office mode', 'Studio mode', 'Transit waiting mode'],
    estimatedTime: '40-55 min',
    category: "Control",
    backImage: imgRectangle138
  },
  {
    id: 'adaptive-logo',
    title: 'Adaptive Logo System',
    prompt: 'Create a logo system that changes by time of day or weather, while preserving brand recognition.',
    objective: 'Balance identity consistency with live environmental variation.',
    constraints: [
      'Keep one invariant structural element across all states.',
      'Prepare at least four environmental states.',
      'Document where adaptation should stop to avoid visual noise.',
    ],
    outputs: ['State matrix', 'Master logo + variants', 'Usage rule card'],
    variations: ['Weather-driven', 'Light-driven', 'Season-driven'],
    estimatedTime: '25-35 min',
    category: "Spontaneity",
    backImage: imgRectangle139
  },
  {
    id: 'chained-type',
    title: 'Chained Typeface',
    prompt: 'Build a type concept where each letter inherits one formal trait from the previous letter, creating a narrative sequence.',
    objective: 'Turn typography into a directional system with memory.',
    constraints: [
      'Each glyph must inherit exactly one explicit trait from the previous glyph.',
      'Inheritance rule should be visible but not fully deterministic.',
      'Demonstrate behavior on a pangram and a short title.',
    ],
    outputs: ['Rule grid', 'Sample alphabet strip', 'Narrative specimen'],
    variations: ['Stroke width inheritance', 'Terminal inheritance', 'Counter-shape inheritance'],
    estimatedTime: '35-50 min',
    category: "Symbiosis",
    backImage: imgRectangle140
  },
  {
    id: 'material-warning-system',
    title: 'Material-Specific Warning System',
    prompt: 'Design a family of do-not-touch plaques for textile, metal, paper, and media objects, all derived from one shared template.',
    objective: 'Turn conservation logic into a coherent sign system instead of four isolated notices.',
    constraints: [
      'Keep one invariant structural template across all material types.',
      'Differentiate material behavior through code, not illustration-heavy decoration.',
      'Show how the system scales from label size to wall sign size.',
    ],
    outputs: ['Template sheet', 'Four material variants', 'Usage mockup'],
    variations: ['Museum mode', 'Library mode', 'Private archive mode'],
    estimatedTime: '30-40 min',
    category: "Control",
    backImage: imgRectangle138
  },
  {
    id: 'nonlinear-intersection-signage',
    title: 'Nonlinear Intersection Signage',
    prompt: 'Design a strict traffic sign family for a chaotic, nonlinear intersection where five roads meet at odd angles.',
    objective: 'Impose legibility and hierarchy on a junction that resists standard road logic.',
    constraints: [
      'Use a disciplined sign grammar with no ad hoc symbols.',
      'Assume the intersection geometry is genuinely awkward, not stylized for convenience.',
      'Resolve priority, warning, and direction with a limited visual vocabulary.',
    ],
    outputs: ['Sign family sheet', 'Intersection diagram', 'Driver-view simulation'],
    variations: ['Rural junction', 'Industrial edge', 'Dense urban approach'],
    estimatedTime: '35-50 min',
    category: "Control",
    backImage: imgRectangle140
  },
  {
    id: 'mirrored-noise-module',
    title: 'Mirrored Noise Module',
    prompt: 'Draw noise using one base fragment on a grid, with every noisy element built from that fragment mirrored across four axes.',
    objective: 'Construct visual turbulence from a single controlled rule set.',
    constraints: [
      'Use only one foundational fragment for the whole system.',
      'All transformations must come from mirroring, rotation, or placement on the grid.',
      'The result should read as noise, not as a decorative tile.',
    ],
    outputs: ['Base fragment study', 'Noise field', 'Rule breakdown'],
    variations: ['High-density field', 'Sparse field', 'Black-and-white only'],
    estimatedTime: '25-35 min',
    category: "Control",
    backImage: imgRectangle137
  },
  {
    id: 'single-module-alphabet',
    title: 'Single-Module Alphabet',
    prompt: 'Build a 26-sign alphabet without using letters, choosing one geometric module and one fixed grid such as 5x5.',
    objective: 'Push symbolic differentiation out of a minimal construction kit.',
    constraints: [
      'Use only one module family: circle, square, or straight line.',
      'Keep all signs on one shared grid with consistent proportions.',
      'Each sign must remain distinct without relying on lettering habits.',
    ],
    outputs: ['26-sign set', 'Grid logic board', 'Specimen phrase'],
    variations: ['Circle-only set', 'Square-only set', 'Line-only set'],
    estimatedTime: '45-60 min',
    category: "Control",
    backImage: imgRectangle135
  },
  {
    id: 'usage-weighted-elevator-panel',
    title: 'Usage-Weighted Elevator Panel',
    prompt: 'Design an elevator control interface where the location of every button is determined only by frequency of use.',
    objective: 'Replace default spatial symmetry with behavioral hierarchy.',
    constraints: [
      'Base placement on an explicit frequency model.',
      'Do not fall back on conventional numeric order unless the model demands it.',
      'Explain how first-time users recover orientation.',
    ],
    outputs: ['Panel layout', 'Frequency map', 'Wayfinding note'],
    variations: ['Office tower', 'Hospital core', 'Transit hub'],
    estimatedTime: '30-45 min',
    category: "Control",
    backImage: imgRectangle136
  },
  {
    id: 'emotion-indexed-museum-archive',
    title: 'Emotion-Indexed Museum Archive',
    prompt: 'Design an archival system for a museum that classifies artifacts by the emotions they are meant to provoke rather than by era or culture.',
    objective: 'Invent a retrieval structure based on affect instead of chronology.',
    constraints: [
      'Define a finite emotional taxonomy before drawing the archive.',
      'Show how one artifact could sit near another from a different century.',
      'Keep the system operational, not purely poetic.',
    ],
    outputs: ['Taxonomy chart', 'Archive interface', 'Sample shelf logic'],
    variations: ['Cold institutional tone', 'Warm pedagogical tone', 'Research-heavy tone'],
    estimatedTime: '40-55 min',
    category: "Control",
    backImage: imgRectangle139
  },
  {
    id: 'voice-responsive-type-system',
    title: 'Voice-Responsive Type System',
    prompt: 'Design a typographic system in which letter weight and width are directly controlled by the loudness and pitch of a speaking voice.',
    objective: 'Translate live vocal data into type behavior without losing a stable alphabet.',
    constraints: [
      'Map loudness and pitch to two separate typographic dimensions.',
      'Keep the mapping legible enough to compare different voices.',
      'Demonstrate the system on at least two contrasting spoken samples.',
    ],
    outputs: ['Mapping diagram', 'Responsive glyph sheet', 'Voice-to-type specimen'],
    variations: ['Editorial system', 'Poster system', 'Live caption system'],
    estimatedTime: '40-55 min',
    category: "Control",
    backImage: imgRectangle137
  },
  {
    id: 'endless-queue-circuit',
    title: 'Endless Queue Circuit',
    prompt: 'Draw a queue route that never ends on a modular grid, with fixed corridor widths and turning radii, forming a closed loop with no beginning or end.',
    objective: 'Make circulation feel bureaucratically precise and psychologically absurd at the same time.',
    constraints: [
      'Use one corridor width and one turning radius throughout.',
      'The route must close cleanly into itself.',
      'Show how people would read the system without a visible start point.',
    ],
    outputs: ['Plan drawing', 'Flow diagram', 'Rule legend'],
    variations: ['Airport security', 'Civic office', 'Amusement ride queue'],
    estimatedTime: '35-45 min',
    category: "Control",
    backImage: imgRectangle138
  },
  {
    id: 'civic-routine-dial',
    title: 'Civic Routine Dial',
    prompt: 'Design a dial for a fictional city that values synchronized routines; besides time, it must also display the designated collective activity.',
    objective: 'Merge civic scheduling and timekeeping into one ceremonial instrument.',
    constraints: [
      'Time and activity must be readable at the same glance.',
      'Treat the city as rule-driven rather than playful.',
      'Avoid building a generic smart dashboard.',
    ],
    outputs: ['Dial face', 'Activity code system', 'Street-use mockup'],
    variations: ['Transit city', 'Factory city', 'Monastic city'],
    estimatedTime: '30-40 min',
    category: "Control",
    backImage: imgRectangle136
  },
  {
    id: 'dice-mutating-board-game',
    title: 'Dice-Mutating Board Game',
    prompt: 'Design a tabletop game whose rules change every time the die is rolled.',
    objective: 'Build a playable system that accepts instability as a core rule.',
    constraints: [
      'The die must alter rules, not merely produce movement.',
      'Players should still be able to track the current state of play.',
      'Document one mechanism that prevents total collapse into chaos.',
    ],
    outputs: ['Board concept', 'Rule mutation chart', 'Playtest snapshot'],
    variations: ['Family game', 'Strategy game', 'Party game'],
    estimatedTime: '35-50 min',
    category: "Spontaneity",
    backImage: imgRectangle135
  },
  {
    id: 'shifted-layout-logo',
    title: 'Shifted-Layout Logo',
    prompt: 'Design a logo for a company whose name was produced by typing a familiar word on the wrong keyboard layout; the mistaken spelling is the official name.',
    objective: 'Treat accidental input as a deliberate brand asset.',
    constraints: [
      'Keep the keyboard-slip origin visible in the concept.',
      'Do not correct the word into a normal spelling.',
      'Show how the logo teaches the audience to pronounce the name.',
    ],
    outputs: ['Wordmark options', 'Keyboard-origin diagram', 'Mini identity sample'],
    variations: ['Tech startup', 'Publishing house', 'Fashion label'],
    estimatedTime: '25-35 min',
    category: "Spontaneity",
    backImage: imgRectangle136
  },
  {
    id: 'infinite-trinket-package',
    title: 'Infinite Trinket Package',
    prompt: 'Design packaging for a product whose contents are chosen randomly from a huge pool of small objects, making repetition almost impossible.',
    objective: 'Sell unpredictability as the core promise instead of the individual item.',
    constraints: [
      'The package must work without knowing the exact item inside.',
      'Signal rarity without drifting into luxury cliches.',
      'Explain how the system balances surprise and trust.',
    ],
    outputs: ['Primary package concept', 'Variant logic', 'Reveal sequence'],
    variations: ['Toy format', 'Collectible format', 'Mail-order format'],
    estimatedTime: '35-45 min',
    category: "Spontaneity",
    backImage: imgRectangle139
  },
  {
    id: 'abstract-standard-banknote',
    title: 'Abstract Standard Banknote',
    prompt: 'Design a banknote for a state whose economy is pegged to one randomly selected abstract concept each year; the note must visually encode that chosen basis of value.',
    objective: 'Turn monetary design into a record of unstable ideology.',
    constraints: [
      'Choose one abstract concept before drawing the note.',
      'Embed the concept through pattern, symbol, and denomination logic.',
      'Preserve enough security cues that the object still reads as currency.',
    ],
    outputs: ['Banknote front', 'Banknote reverse', 'Concept rationale'],
    variations: ['Trust standard', 'Memory standard', 'Silence standard'],
    estimatedTime: '45-60 min',
    category: "Spontaneity",
    backImage: imgRectangle137
  },
  {
    id: 'fold-led-poster',
    title: 'Fold-Led Poster',
    prompt: 'Design a poster whose composition is entirely based on random paper folds: crumple a sheet, unfold it, and use only a selected fraction of those creases to place the layout.',
    objective: 'Let accidental physical structure become the hidden grid of the poster.',
    constraints: [
      'Use only a limited subset of the folds as compositional guides.',
      'Do not redraw the crease map into something cleaner.',
      'Show which folds are active and which were rejected.',
    ],
    outputs: ['Crease extraction sheet', 'Poster composition', 'Selection logic note'],
    variations: ['Event poster', 'Book poster', 'Film poster'],
    estimatedTime: '30-40 min',
    category: "Spontaneity",
    backImage: imgRectangle140
  },
  {
    id: 'shuffle-generated-playlist-cover',
    title: 'Shuffle-Generated Playlist Cover',
    prompt: 'Design a cover for a randomly assembled playlist by locking in the first three shuffled tracks and visually reconciling their moods or genres without text or logos.',
    objective: 'Build one visual identity from an unstable sonic mixture.',
    constraints: [
      'Base the concept on exactly three tracks captured from shuffle mode.',
      'Do not use artist names, titles, or genre labels on the cover.',
      'Each track should leave a visible trace in the final composition.',
    ],
    outputs: ['Mood board triad', 'Cover artwork', 'Track-to-form mapping'],
    variations: ['Ambient clash', 'Pop clash', 'Noise clash'],
    estimatedTime: '25-35 min',
    category: "Spontaneity",
    backImage: imgRectangle139
  },
  {
    id: 'latency-line-composition',
    title: 'Latency Line Composition',
    prompt: 'Draw a composition in which every line length is proportional to the loading time of random websites visited over a ten-minute period.',
    objective: 'Convert waiting time into measurable graphic structure.',
    constraints: [
      'Use real loading times captured during one session.',
      'Preserve the proportional logic rather than smoothing it for beauty.',
      'Document the sampling method alongside the composition.',
    ],
    outputs: ['Timing log', 'Line composition', 'Legend or scale note'],
    variations: ['Monochrome build', 'Data-poster build', 'Dense field build'],
    estimatedTime: '30-45 min',
    category: "Spontaneity",
    backImage: imgRectangle138
  },
  {
    id: 'headline-collision-film-poster',
    title: 'Headline-Collision Film Poster',
    prompt: 'Design a film poster whose title is assembled from three random news headlines taken from your feed.',
    objective: 'Force narrative out of unrelated current language.',
    constraints: [
      'Use three real headlines from one capture moment.',
      'The poster should imply a film world without relying on stills from an actual movie.',
      'Keep the collision legible rather than burying it in mood alone.',
    ],
    outputs: ['Headline assembly sheet', 'Poster draft', 'Narrative logline'],
    variations: ['Thriller reading', 'Satire reading', 'Sci-fi reading'],
    estimatedTime: '30-40 min',
    category: "Spontaneity",
    backImage: imgRectangle135
  },
  {
    id: 'hyper-personalized-manual',
    title: 'Hyper-Personalized Manual',
    prompt: 'Design the cover for a user manual belonging to software that adapts so perfectly to one person that it becomes useless to everybody else.',
    objective: 'Visualize hyper-personalization as both care and exclusion.',
    constraints: [
      'The cover must imply a single intended reader.',
      'Keep the artifact recognizably instructional rather than purely speculative.',
      'Signal what becomes unreadable to outsiders.',
    ],
    outputs: ['Manual cover', 'Personalization logic note', 'Alternate outsider version'],
    variations: ['Enterprise software', 'Creative tool', 'Health app'],
    estimatedTime: '25-35 min',
    category: "Symbiosis",
    backImage: imgRectangle136
  },
  {
    id: 'randomized-dose-packaging',
    title: 'Randomized Dose Packaging',
    prompt: 'Design medicine packaging for a prescription that assigns a different color-sequenced pill order to each patient.',
    objective: 'Make variable dosage feel precise rather than alarming.',
    constraints: [
      'Show how one package supports patient-specific sequences.',
      'Keep safety cues stronger than visual novelty.',
      'Explain how the system avoids dosing confusion.',
    ],
    outputs: ['Package front', 'Dose logic panel', 'Patient-specific variant'],
    variations: ['Clinic version', 'Pharmacy version', 'Emergency version'],
    estimatedTime: '35-45 min',
    category: "Symbiosis",
    backImage: imgRectangle137
  },
  {
    id: 'postcard-to-your-past-self',
    title: 'Postcard to Your Past Self',
    prompt: 'Design a postcard that can be sent to your past self, splitting the surface into what the past wants to say and what the present is ready to hear.',
    objective: 'Give two temporal voices two distinct visual languages on one small field.',
    constraints: [
      'Divide the card into two clearly different zones.',
      'Let the two zones speak to each other rather than sit side by side passively.',
      'Keep the artifact postcard-sized and message-driven.',
    ],
    outputs: ['Front composition', 'Back composition', 'Voice contrast study'],
    variations: ['Tender tone', 'Regret tone', 'Instructional tone'],
    estimatedTime: '25-35 min',
    category: "Symbiosis",
    backImage: imgRectangle136
  },
  {
    id: 'polite-false-wayfinding',
    title: 'Polite False Wayfinding',
    prompt: 'Design navigation signs for a park where every pointer lies, but does so with such grace that people smile instead of getting angry.',
    objective: 'Balance disorientation with charm inside a believable sign system.',
    constraints: [
      'The signs must still read as genuine wayfinding objects.',
      'The deception should feel deliberate, not incompetent.',
      'Build one rule that keeps the lies elegant and consistent.',
    ],
    outputs: ['Sign set', 'Behavior rule', 'Park placement mockup'],
    variations: ['Botanical park', 'Sculpture park', 'Historic park'],
    estimatedTime: '30-40 min',
    category: "Symbiosis",
    backImage: imgRectangle138
  },
  {
    id: 'logo-for-nothing',
    title: 'Logo for Nothing',
    prompt: 'Design a logo for a company that sells nothing at all: empty field, vacancy, absence made desirable.',
    objective: 'Brand emptiness without turning it into a joke too early.',
    constraints: [
      'The identity must make absence feel intentional and desirable.',
      'Avoid generic minimalism that could fit almost anything.',
      'Show at least one touchpoint where the promise of nothing becomes visible.',
    ],
    outputs: ['Logo system', 'Packaging or signage sample', 'Positioning line'],
    variations: ['Luxury nothing', 'Mass-market nothing', 'Concept-store nothing'],
    estimatedTime: '30-40 min',
    category: "Symbiosis",
    backImage: imgRectangle139
  },
  {
    id: 'how-not-to-draw-manual',
    title: 'How Not to Draw Manual',
    prompt: 'Design an instruction manual explaining how not to draw, using only simple geometric shapes and a step-based user-guide structure.',
    objective: 'Treat negation as a procedural design problem rather than a slogan.',
    constraints: [
      'Use a clearly numbered instructional sequence.',
      'Rely on simple shapes rather than expressive illustration.',
      'Make the prohibition readable and slightly absurd at the same time.',
    ],
    outputs: ['Instruction spread', 'Icon system', 'Cover or title page'],
    variations: ['Children\u2019s guide', 'Corporate guide', 'Art-school guide'],
    estimatedTime: '30-40 min',
    category: "Symbiosis",
    backImage: imgRectangle140
  },
  {
    id: 'forced-protocol-drawing',
    title: 'Forced-Protocol Drawing',
    prompt: 'Draw the thing you do not want to draw, but only through a prewritten protocol such as fixed timing, tool swaps, or mandatory pauses.',
    objective: 'Use procedural discipline to move through resistance.',
    constraints: [
      'Define the protocol before the drawing begins.',
      'Keep the drawing obedient to timing or tool-change rules.',
      'Record where the protocol helps and where it becomes punitive.',
    ],
    outputs: ['Protocol card', 'Drawing outcome', 'Failure log'],
    variations: ['Five-minute sprint', 'Two-minute tool shift', 'Blind-start protocol'],
    estimatedTime: '20-30 min',
    category: "Symbiosis",
    backImage: imgRectangle135
  },
  {
    id: 'late-start-poster-series',
    title: 'Late-Start Poster Series',
    prompt: 'Design a poster series for a performance that never starts on time; every poster keeps the same composition, while the time layer touches and shifts against the previous one by a fixed rule.',
    objective: 'Make delay itself become the visible dramaturgy of the series.',
    constraints: [
      'Keep the base composition identical across the series.',
      'Change only the time layer through one repeatable displacement rule.',
      'The sequence should show accumulation, not mere replacement.',
    ],
    outputs: ['Poster sequence', 'Time-shift rule', 'Series overview strip'],
    variations: ['Opera series', 'Experimental theatre', 'Dance performance'],
    estimatedTime: '35-50 min',
    category: "Symbiosis",
    backImage: imgRectangle136
  },
  {
    id: 'opposite-theme-festival',
    title: 'Opposite-Theme Festival',
    prompt: 'Design a poster identity for a fictional festival that switches each year to the exact opposite theme, with a visual system capable of yielding both poles.',
    objective: 'Build one identity engine that can generate two opposed readings.',
    constraints: [
      'The transformation between poles must come from a clear rule such as inversion, rotation, or reflection.',
      'Both theme states should feel equally intentional.',
      'Show how the identity survives beyond a single poster.',
    ],
    outputs: ['Dual-state poster', 'Transformation rule', 'Festival identity sample'],
    variations: ['Light vs shadow', 'Silence vs noise', 'Order vs excess'],
    estimatedTime: '35-45 min',
    category: "Symbiosis",
    backImage: imgRectangle139
  }
];

const blurSuggestion = (effect: BlurEffect, note: string): EffectSuggestion => ({ tool: 'blur', effect, note });
const warpSuggestion = (effect: WarpEffect, note: string): EffectSuggestion => ({ tool: 'warp', effect, note });
const colorSuggestion = (effect: ColorEffect, note: string): EffectSuggestion => ({ tool: 'color', effect, note });

const BLUR_LABELS = Object.fromEntries(BLUR_EFFECTS.map(({ id, label }) => [id, label])) as Record<BlurEffect, string>;
const WARP_LABELS = Object.fromEntries(WARP_EFFECTS.map(({ id, label }) => [id, label])) as Record<WarpEffect, string>;
const COLOR_LABELS = Object.fromEntries(COLOR_EFFECTS.map(({ id, label }) => [id, label])) as Record<ColorEffect, string>;

const IDEA_EFFECT_SUGGESTIONS: Record<string, EffectSuggestion[]> = {
  'gesture-product': [
    warpSuggestion('origami', 'Turn the accidental line into folded product planes.'),
    warpSuggestion('saddle', 'Test whether the object can hold tension through curvature.'),
    colorSuggestion('mercury', 'See if the form reads as polished industrial mass.'),
  ],
  'time-locked-poster': [
    blurSuggestion('motion', 'Let the locked minute drive the whole directional urgency.'),
    colorSuggestion('quantum', 'Push the chosen time into a heated event register.'),
    warpSuggestion('scanner', 'Make the layout feel scheduled, swept, and timed.'),
  ],
  'anti-perfect-type': [
    blurSuggestion('haar', 'Introduce controlled detail loss as refinement increases.'),
    colorSuggestion('glyphic', 'Etch the type until perfection starts to calcify.'),
    warpSuggestion('slit', 'Break reading through precise structural interruptions.'),
  ],
  'adaptive-chair': [
    warpSuggestion('spline', 'Model body-shift as a smooth support bend.'),
    blurSuggestion('tensor', 'Trace directional comfort rather than generic softness.'),
    colorSuggestion('relight', 'Show posture states through changing support light.'),
  ],
  'adaptive-logo': [
    colorSuggestion('splitgrade', 'Shift mood by condition without redrawing the mark.'),
    warpSuggestion('fan', 'Let the logo spread differently by external state.'),
    colorSuggestion('haze', 'Test softer atmospheric adaptation across lighting changes.'),
  ],
  'chained-type': [
    colorSuggestion('glyphic', 'Make inherited traits feel etched and explicit.'),
    warpSuggestion('loom', 'Turn glyph memory into a woven sequence.'),
    blurSuggestion('channel', 'Let inherited offsets drift from letter to letter.'),
  ],
  'material-warning-system': [
    blurSuggestion('shape', 'Treat each warning plaque as a controlled aperture system.'),
    warpSuggestion('origami', 'Fold one template into material-specific warning states.'),
    colorSuggestion('isophote', 'Separate textile, metal, paper, and media by contour tone.'),
  ],
  'nonlinear-intersection-signage': [
    warpSuggestion('scanner', 'Build directional sweeps for conflicting road entries.'),
    warpSuggestion('lattice', 'Hold the system together with strict grid tension.'),
    colorSuggestion('splitgrade', 'Split danger, direction, and priority into clean tiers.'),
  ],
  'mirrored-noise-module': [
    blurSuggestion('haar', 'Push the field toward wavelet-like modular noise.'),
    warpSuggestion('kaleidoscope', 'Stress the mirrored-axis logic without changing the fragment.'),
    colorSuggestion('isophote', 'Reveal density changes as controlled contour bands.'),
  ],
  'single-module-alphabet': [
    blurSuggestion('shape', 'Treat the module as a reusable aperture instead of ornament.'),
    warpSuggestion('loom', 'Test whether repetition can still carry sequence.'),
    colorSuggestion('glyphic', 'Make the sign set read like an etched system.'),
  ],
  'usage-weighted-elevator-panel': [
    warpSuggestion('terrace', 'Step the interface according to frequency tiers.'),
    blurSuggestion('tensor', 'Pull attention along the most-used directional paths.'),
    colorSuggestion('splitgrade', 'Separate daily traffic, rare floors, and service logic.'),
  ],
  'emotion-indexed-museum-archive': [
    colorSuggestion('nebula', 'Let affect map the archive instead of chronology.'),
    warpSuggestion('depth', 'Cluster artifacts by emotional gravity.'),
    blurSuggestion('field', 'Test soft thresholds between neighboring feelings.'),
  ],
  'voice-responsive-type-system': [
    colorSuggestion('eigenmap', 'Map pitch and loudness into lamellar tonal change.'),
    blurSuggestion('tensor', 'Follow vocal directionality rather than uniform blur.'),
    warpSuggestion('wave', 'Translate speech into controlled amplitude shifts.'),
  ],
  'endless-queue-circuit': [
    warpSuggestion('lattice', 'Lock the route into a strict modular corridor field.'),
    warpSuggestion('scanner', 'Turn circulation into a procedural sweep.'),
    colorSuggestion('guilloche', 'Densify the loop like a security pattern with no exit.'),
  ],
  'civic-routine-dial': [
    warpSuggestion('fan', 'Organize collective activity radially around time.'),
    colorSuggestion('splitgrade', 'Give each civic phase a distinct tonal regime.'),
    blurSuggestion('halation', 'Make peak ritual moments bloom slightly.'),
  ],
  'dice-mutating-board-game': [
    warpSuggestion('jitter', 'Let each roll destabilize the board state.'),
    blurSuggestion('echo', 'Show rule residue from previous turns.'),
    colorSuggestion('datamosh', 'Push mutation into visible system corruption.'),
  ],
  'shifted-layout-logo': [
    blurSuggestion('channel', 'Misregistration fits keyboard drift immediately.'),
    warpSuggestion('shear', 'Nudge the mark off-axis without losing identity.'),
    colorSuggestion('glitch', 'Translate keyboard error into brand behavior.'),
  ],
  'infinite-trinket-package': [
    colorSuggestion('opal', 'Sell surprise as iridescent possibility.'),
    warpSuggestion('fragment', 'Show contents as endlessly reconfigurable clusters.'),
    blurSuggestion('prism', 'Turn the unknown interior into spectral promise.'),
  ],
  'abstract-standard-banknote': [
    colorSuggestion('guilloche', 'Start from currency-grade line logic.'),
    warpSuggestion('crystallize', 'Encode value as faceted abstract structure.'),
    blurSuggestion('surface', 'Keep the note designed, secure, and materially sharp.'),
  ],
  'fold-led-poster': [
    warpSuggestion('origami', 'Use the fold map as the actual composition engine.'),
    blurSuggestion('shape', 'Make selected creases feel structural rather than decorative.'),
    colorSuggestion('isophote', 'Turn fold depth into readable tonal hierarchy.'),
  ],
  'shuffle-generated-playlist-cover': [
    colorSuggestion('haze', 'Blend three moods into one lifted atmosphere.'),
    blurSuggestion('chromatic', 'Let genre clash split across channels.'),
    warpSuggestion('wave', 'Bind the tracks through one moving rhythm field.'),
  ],
  'latency-line-composition': [
    warpSuggestion('scanner', 'Make load time feel like scan progression.'),
    blurSuggestion('motion', 'Turn waiting time into directional lengths.'),
    colorSuggestion('cinema', 'Grade fast and slow zones into one technical field.'),
  ],
  'headline-collision-film-poster': [
    warpSuggestion('fracture', 'Let conflicting headlines collide as fault lines.'),
    blurSuggestion('halation', 'Keep the poster cinematic rather than only editorial.'),
    colorSuggestion('quantum', 'Push the assembled title into a pressurized register.'),
  ],
  'hyper-personalized-manual': [
    warpSuggestion('depth', 'Separate insider clarity from outsider exclusion.'),
    blurSuggestion('defocus', 'Fade the parts that outsiders should not grasp.'),
    colorSuggestion('splitgrade', 'Differentiate owner-only and public-facing states.'),
  ],
  'randomized-dose-packaging': [
    colorSuggestion('risoMatrix', 'Test coded color sequencing across pill sets.'),
    warpSuggestion('tiles', 'Organize changing doses as modular cells.'),
    blurSuggestion('channel', 'Make color misalignment behave like an active warning.'),
  ],
  'postcard-to-your-past-self': [
    blurSuggestion('echo', 'Let past and present voices overlap without fully merging.'),
    warpSuggestion('droste', 'Fold one self back into another.'),
    colorSuggestion('splitgrade', 'Separate the two temporal voices in one field.'),
  ],
  'polite-false-wayfinding': [
    warpSuggestion('slit', 'Create elegant directional lies through surgical offsets.'),
    colorSuggestion('mirage', 'Make the deception feel inviting instead of hostile.'),
    blurSuggestion('motion', 'Give the sign a gentle directional pull.'),
  ],
  'logo-for-nothing': [
    blurSuggestion('field', 'Build absence as a zone rather than a mark.'),
    colorSuggestion('haze', 'Make emptiness feel atmospheric and desirable.'),
    warpSuggestion('magnet', 'Let the identity pull around a missing center.'),
  ],
  'how-not-to-draw-manual': [
    colorSuggestion('glyphic', 'Keep the instruction set diagrammatic and etched.'),
    warpSuggestion('loom', 'Build the steps as a woven procedural system.'),
    blurSuggestion('box', 'Strip the page back to blunt instructional logic.'),
  ],
  'forced-protocol-drawing': [
    blurSuggestion('motion', 'Expose timed gesture as evidence instead of polish.'),
    warpSuggestion('terrace', 'Quantize the drawing into strict procedural steps.'),
    colorSuggestion('crossProcess', 'Print the protocol like an imposed exercise sheet.'),
  ],
  'late-start-poster-series': [
    blurSuggestion('echo', 'Accumulate every missed start time in one field.'),
    warpSuggestion('scanner', 'Shift the time layer by one repeatable sweep.'),
    colorSuggestion('quantum', 'Keep delay feeling theatrical rather than clerical.'),
  ],
  'opposite-theme-festival': [
    colorSuggestion('splitgrade', 'Build two opposed moods from one grading logic.'),
    warpSuggestion('polar', 'Flip the identity through inversion instead of redesign.'),
    blurSuggestion('prism', 'Let one theme split into two readable poles.'),
  ],
};

const getSuggestionLabel = (suggestion: EffectSuggestion) => {
  if (suggestion.tool === 'blur') return BLUR_LABELS[suggestion.effect];
  if (suggestion.tool === 'warp') return WARP_LABELS[suggestion.effect];
  return COLOR_LABELS[suggestion.effect];
};

export function IdeasPage({
  onNavigateToArchive,
  onNavigateToEffect,
  selectedFilter: controlledFilter,
  onFilterChange,
  language = 'en',
}: {
  onNavigateToArchive?: () => void;
  onNavigateToEffect?: (tool: EffectTool, effectId: BlurEffect | WarpEffect | ColorEffect) => void;
  selectedFilter?: ArchiveFilter;
  onFilterChange?: (filter: ArchiveFilter) => void;
  language?: UILanguage;
}) {
  const [internalFilter, setInternalFilter] = useState<ArchiveFilter>('all');
  const selectedFilter = controlledFilter ?? internalFilter;
  const setSelectedFilter = onFilterChange ?? setInternalFilter;

  const [currentCardIndex, setCurrentCardIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const [cardsLoaded, setCardsLoaded] = useState(false);
  const copyResetTimerRef = useRef<number | null>(null);

  const filteredIdeas =
    selectedFilter === 'all'
      ? ideas
      : ideas.filter((idea) => idea.category.toLowerCase() === selectedFilter.toLowerCase());

  useEffect(() => {
    const timer = window.setTimeout(() => setCardsLoaded(true), 320);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (filteredIdeas.length === 0) {
      setCurrentCardIndex(0);
      setIsFlipped(false);
      return;
    }

    setCurrentCardIndex(Math.floor(Math.random() * filteredIdeas.length));
    setIsFlipped(false);
  }, [selectedFilter]);

  useEffect(() => {
    if (filteredIdeas.length === 0) {
      setCurrentCardIndex(0);
      return;
    }

    setCurrentCardIndex((prev) => Math.min(prev, filteredIdeas.length - 1));
  }, [filteredIdeas.length]);

  useEffect(
    () => () => {
      if (copyResetTimerRef.current) {
        window.clearTimeout(copyResetTimerRef.current);
      }
    },
    [],
  );

  const currentIdea = filteredIdeas[currentCardIndex] ?? ideas[0];
  const currentIdeaSuggestions = IDEA_EFFECT_SUGGESTIONS[currentIdea.id] ?? [];
  const currentFilteredIndex = filteredIdeas.length === 0 ? 0 : currentCardIndex;
  const palette = {
    pageBg: 'var(--surface-elevated-bg)',
    dropdownBg: 'var(--panel-shell-bg)',
    sectionBg: 'var(--panel-subtle-bg)',
    cardBg: 'var(--panel-subtle-bg)',
    cardBgStrong: 'var(--panel-soft-bg)',
    imageFrameBg: 'var(--panel-shell-bg)',
    imageCaptionBg: 'var(--panel-shell-strong-bg)',
    neutralButtonBg: 'var(--panel-soft-bg)',
    neutralButtonHoverBg: 'var(--panel-hover-bg)',
    neutralBorder: 'var(--surface-border-soft)',
    strongBorder: 'var(--surface-border-strong)',
    text: 'var(--color-text-strong)',
    textSoft: 'var(--color-text-soft)',
    textMuted: 'var(--color-text-muted)',
    textFaint: 'var(--color-text-faint)',
  } as const;

  const ideaQueue = filteredIdeas
    .map((idea, index) => ({ idea, index }))
    .filter(({ index }) => index !== currentFilteredIndex)
    .slice(0, 4);
  const formatNarrative = (text: string) => formatMicrocopy(translateContent(text, language), { keepWidow: true });
  const formatUi = (text: string) => formatMicrocopy(translateUiToken(text, language), { keepWidow: false });

  const triggerCopiedState = () => {
    setCopied(true);
    if (copyResetTimerRef.current) {
      window.clearTimeout(copyResetTimerRef.current);
    }
    copyResetTimerRef.current = window.setTimeout(() => setCopied(false), 1600);
  };

  const handleCopy = async () => {
    const promptLabel = language === 'ru' ? '\u041f\u0440\u043e\u043c\u043f\u0442' : 'Prompt';
    const objectiveLabel = language === 'ru' ? '\u0417\u0430\u0434\u0430\u0447\u0430' : 'Objective';
    const timeLabel = language === 'ru' ? '\u0414\u043b\u0438\u0442\u0435\u043b\u044c\u043d\u043e\u0441\u0442\u044c' : 'Estimated time';
    const categoryLabel = language === 'ru' ? '\u041a\u0430\u0442\u0435\u0433\u043e\u0440\u0438\u044f' : 'Category';
    const text = [
      `${translateContent(currentIdea.title, language)}`,
      '',
      `${promptLabel}: ${translateContent(currentIdea.prompt, language)}`,
      `${objectiveLabel}: ${translateContent(currentIdea.objective, language)}`,
      `${timeLabel}: ${formatUi(currentIdea.estimatedTime)}`,
      `${categoryLabel}: ${formatUi(currentIdea.category)}`,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(text);
      triggerCopiedState();
    } catch (_error) {
      triggerCopiedState();
    }
  };

  const handleActivateSuggestion = (suggestion: EffectSuggestion) => {
    if (onNavigateToEffect) {
      onNavigateToEffect(suggestion.tool, suggestion.effect);
      return;
    }

    const tryWithLabel = language === 'ru' ? '\u041f\u043e\u043f\u0440\u043e\u0431\u0443\u0439 \u0441' : 'Try with';
    const text = `${translateContent(currentIdea.title, language)}\n${tryWithLabel}: ${suggestion.tool} / ${getSuggestionLabel(suggestion)}\n${translateContent(suggestion.note, language)}`;
    navigator.clipboard.writeText(text).then(triggerCopiedState).catch(triggerCopiedState);
  };

  const shuffleCard = () => {
    if (filteredIdeas.length <= 1) return;
    let nextIndex = currentFilteredIndex;
    while (nextIndex === currentFilteredIndex) {
      nextIndex = Math.floor(Math.random() * filteredIdeas.length);
    }
    setCurrentCardIndex(nextIndex);
    setIsFlipped(false);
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
            : palette.neutralButtonBg,
        border:
          selectedFilter === id
            ? '1px solid var(--accent-strong-border)'
            : `1px solid ${palette.strongBorder}`,
        color: selectedFilter === id ? 'var(--color-accent)' : palette.textSoft,
        transition: 'all 0.28s cubic-bezier(0.22, 1, 0.36, 1)',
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
        event.currentTarget.style.backgroundColor = palette.neutralButtonBg;
        event.currentTarget.style.borderColor = palette.strongBorder;
        event.currentTarget.style.color = palette.textSoft;
      }}
    >
      <div className="type-ui-lg flex flex-col justify-center leading-[0] not-italic">
        <p className="leading-[28.777px]">{formatUi(label)}</p>
      </div>
    </button>
  );

  return (
    <div
      className="relative size-full rounded-squircle-xl overflow-hidden"
      style={{
        backgroundColor: palette.pageBg,
        backdropFilter: 'var(--surface-elevated-filter)',
        WebkitBackdropFilter: 'var(--surface-elevated-filter)',
        border: `1px solid ${palette.neutralBorder}`,
      }}
    >
      <div className="absolute left-1/2 top-[15px] -translate-x-1/2 flex items-center gap-[4px] z-10">
        <FilterButton id="all" label="all" />
        <div className="flex items-center gap-[4px]">
          <FilterButton id="control" label="control" />
          <FilterButton id="spontaneity" label="spontaneity" />
          <FilterButton id="symbiosis" label="symbiosis" />
        </div>
      </div>

      <div className="absolute right-[16px] top-[15px] z-20">
        <div className="relative">
          <button
            type="button"
            aria-label={language === 'ru' ? '\u041e\u0442\u043a\u0440\u044b\u0442\u044c \u043c\u0435\u043d\u044e \u0438\u0434\u0435\u0439' : 'Open ideas menu'}
            aria-expanded={showDropdown}
            aria-haspopup="true"
            className="type-ui-lg h-[37px] rounded-squircle-md px-[7px] flex items-center cursor-pointer"
            style={{
              backgroundColor: showDropdown
                ? 'var(--accent-soft-bg)'
                : palette.neutralButtonBg,
              border: showDropdown
                ? '1px solid var(--accent-soft-border)'
                : `1px solid ${palette.strongBorder}`,
              color: showDropdown ? 'var(--color-accent)' : palette.textSoft,
              transition: 'all 0.28s cubic-bezier(0.22, 1, 0.36, 1)',
            }}
            onClick={(event) => {
              event.stopPropagation();
              setShowDropdown((prev) => !prev);
            }}
          >
            <div className="flex flex-col justify-center leading-[0] not-italic">
              <p className="leading-[28.777px]">{formatUi('ideas\u2193')}</p>
            </div>
          </button>

          <AnimatePresence>
            {showDropdown ? (
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                className="absolute top-[42px] right-0 rounded-squircle-md overflow-hidden min-w-[120px]"
                style={{
                  backgroundColor: palette.dropdownBg,
                  backdropFilter: 'var(--surface-elevated-filter)',
                  WebkitBackdropFilter: 'var(--surface-elevated-filter)',
                  border: `1px solid ${palette.neutralBorder}`,
                }}
                onClick={(event) => event.stopPropagation()}
              >
                <button
                  type="button"
                  className="type-ui-lg w-full px-[12px] py-[8px] cursor-pointer text-left"
                  style={{
                    color: palette.textSoft,
                    backgroundColor: 'transparent',
                    border: 'none',
                  }}
                  onMouseEnter={(event) => {
                    event.currentTarget.style.backgroundColor = 'var(--accent-soft-bg)';
                    event.currentTarget.style.color = 'var(--color-accent)';
                  }}
                  onMouseLeave={(event) => {
                    event.currentTarget.style.backgroundColor = 'transparent';
                    event.currentTarget.style.color = palette.textSoft;
                  }}
                  onClick={() => setShowDropdown(false)}
                >
                  <div className="flex flex-col justify-center leading-[0] not-italic">
                    <p className="leading-[28.777px]">{formatUi('ideas')}</p>
                  </div>
                </button>

                <button
                  type="button"
                  className="type-ui-lg w-full px-[12px] py-[8px] cursor-pointer text-left"
                  style={{
                    color: palette.textSoft,
                    backgroundColor: 'transparent',
                    border: 'none',
                  }}
                  onMouseEnter={(event) => {
                    event.currentTarget.style.backgroundColor = 'var(--accent-soft-bg)';
                    event.currentTarget.style.color = 'var(--color-accent)';
                  }}
                  onMouseLeave={(event) => {
                    event.currentTarget.style.backgroundColor = 'transparent';
                    event.currentTarget.style.color = palette.textSoft;
                  }}
                  onClick={() => {
                    setShowDropdown(false);
                    onNavigateToArchive?.();
                  }}
                >
                  <div className="flex flex-col justify-center leading-[0] not-italic">
                    <p className="leading-[28.777px]">{formatUi('articles')}</p>
                  </div>
                </button>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>
      </div>

      {showDropdown ? (
        <button
          type="button"
          className="fixed inset-0 z-10"
          onClick={() => setShowDropdown(false)}
          aria-label={language === 'ru' ? '\u0417\u0430\u043a\u0440\u044b\u0442\u044c \u043c\u0435\u043d\u044e \u0438\u0434\u0435\u0439' : 'Close ideas menu'}
          style={{ border: 'none', backgroundColor: 'transparent' }}
        />
      ) : null}

      <div className="absolute left-[15px] right-[15px] top-[74px] bottom-[15px] grid grid-cols-[minmax(0,1fr)_332px] gap-[14px]">
        <motion.section
          className="rounded-squircle-xl p-[12px] flex flex-col"
          initial={!cardsLoaded ? { opacity: 0, y: 16 } : false}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: cardsLoaded ? 0.42 : 0.2, ease: [0.22, 1, 0.36, 1] }}
          style={{
            backgroundColor: palette.sectionBg,
            border: `1px solid ${palette.neutralBorder}`,
          }}
        >
          <div
            className="h-[428px] rounded-squircle-xl overflow-hidden relative"
            style={{
              border: `1px solid ${palette.strongBorder}`,
              backgroundColor: isFlipped ? palette.cardBgStrong : palette.imageFrameBg,
            }}
          >
            <AnimatePresence mode="wait" initial={false}>
              {isFlipped ? (
                <motion.div
                  key={`${currentIdea.id}-image`}
                  className="absolute inset-0"
                  initial={{ opacity: 0, scale: 1.01 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.995 }}
                  transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
                >
                  <img
                    alt={`${currentIdea.title} inspiration`}
                    src={currentIdea.backImage}
                    loading="lazy"
                    decoding="async"
                    className="absolute inset-0 w-full h-full pointer-events-none"
                    style={{
                      objectFit: 'cover',
                      objectPosition: 'center center',
                      display: 'block',
                      filter: 'saturate(0.84) brightness(0.84)',
                    }}
                  />
                  <div
                    className="absolute inset-0"
                    style={{
                      background:
                        'linear-gradient(180deg, rgba(15,14,15,0.12) 0%, rgba(15,14,15,0.28) 36%, rgba(15,14,15,0.82) 100%)',
                    }}
                  />
                  <div
                    className="absolute left-[14px] top-[14px] rounded-squircle-sm px-[10px] py-[6px]"
                    style={{
                      backgroundColor: palette.imageCaptionBg,
                      border: `1px solid ${palette.strongBorder}`,
                    }}
                  >
                    <p
                      className="type-caption"
                      style={{
                        color: palette.textSoft,
                      }}
                    >
                      {formatUi('reference plate')}
                    </p>
                  </div>
                  <div
                    className="absolute left-[14px] right-[14px] bottom-[14px] rounded-squircle-sm p-[11px]"
                    style={{
                      backgroundColor: palette.imageCaptionBg,
                      border: `1px solid ${palette.strongBorder}`,
                    }}
                  >
                    <p
                      className="type-body-sm type-flow"
                      style={{
                        color: palette.text,
                      }}
                    >
                      {formatNarrative(`visual direction board for ${currentIdea.title}`)}
                    </p>
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  key={`${currentIdea.id}-brief`}
                  className="absolute inset-0 p-[22px] flex flex-col"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                >
                  <div className="flex items-center justify-between gap-[8px]">
                    <div className="flex items-center gap-[7px] flex-wrap">
                      <span
                        className="type-ui inline-flex items-center h-[26px] rounded-squircle-md px-[10px]"
                        style={{
                          backgroundColor: 'var(--accent-soft-bg)',
                          border: '1px solid var(--accent-soft-border)',
                          color: 'var(--color-accent)',
                        }}
                      >
                        {formatUi(currentIdea.category)}
                      </span>
                      <span
                        className="type-caption inline-flex items-center"
                        style={{
                          color: palette.textMuted,
                        }}
                      >
                        {formatUi(currentIdea.estimatedTime)}
                      </span>
                    </div>
                    <span
                      className="type-caption inline-flex items-center h-[26px] rounded-squircle-md px-[10px]"
                      style={{
                        backgroundColor: palette.cardBgStrong,
                        border: `1px solid ${palette.strongBorder}`,
                        color: palette.textMuted,
                      }}
                    >
                      {formatUi(filteredIdeas.length === 0 ? '1 / 1' : `${currentFilteredIndex + 1} / ${filteredIdeas.length}`)}
                    </span>
                  </div>

                  <p
                    className="type-heading-xl mt-[18px]"
                    style={{
                      color: palette.text,
                      maxWidth: '20ch',
                    }}
                  >
                    {formatNarrative(currentIdea.title)}
                  </p>

                  <div className="mt-[20px] max-w-[70ch]">
                    <p
                      className="type-body-lg type-flow"
                      style={{
                        color: palette.textSoft,
                        maxWidth: '44ch',
                      }}
                    >
                      {formatNarrative(currentIdea.prompt)}
                    </p>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <div className="mt-[10px] flex items-center gap-[7px]">
            <button
              type="button"
              onClick={() => setIsFlipped((prev) => !prev)}
              className="type-ui-lg h-[37px] min-w-[108px] rounded-squircle-md px-[12px] flex items-center justify-center cursor-pointer"
              style={{
                backgroundColor: 'var(--accent-soft-bg)',
                border: '1px solid var(--accent-soft-border)',
                color: 'var(--color-accent)',
                transition: 'all 0.25s cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            >
              <div className="flex flex-col justify-center leading-[0] not-italic">
                <p className="leading-[28.777px]">{formatUi(isFlipped ? 'brief' : 'flip')}</p>
              </div>
            </button>

            <button
              type="button"
              onClick={shuffleCard}
              className="type-ui-lg h-[37px] min-w-[132px] rounded-squircle-md px-[12px] flex items-center justify-center cursor-pointer"
              style={{
                backgroundColor: palette.neutralButtonBg,
                border: `1px solid ${palette.strongBorder}`,
                color: palette.textSoft,
                transition: 'all 0.25s cubic-bezier(0.22, 1, 0.36, 1)',
              }}
              onMouseEnter={(event) => {
                event.currentTarget.style.backgroundColor = 'var(--accent-soft-bg)';
                event.currentTarget.style.borderColor = 'var(--accent-soft-border)';
                event.currentTarget.style.color = 'var(--color-accent)';
              }}
              onMouseLeave={(event) => {
                event.currentTarget.style.backgroundColor = palette.neutralButtonBg;
                event.currentTarget.style.borderColor = palette.strongBorder;
                event.currentTarget.style.color = palette.textSoft;
              }}
            >
              <div className="flex flex-col justify-center leading-[0] not-italic">
                <p className="leading-[28.777px]">{formatUi('new brief')}</p>
              </div>
            </button>
          </div>

          <div
            className="mt-[14px] pt-[10px]"
            style={{
              borderTop: '1px solid var(--surface-border-soft)',
            }}
          >
            <div className="mb-[8px]">
              <p
                className="type-caption"
                style={{
                  color: palette.textFaint,
                }}
              >
                {formatUi('next briefs')}
              </p>
            </div>
            <div
              className="grid gap-[8px]"
              style={{
                gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
              }}
            >
            {ideaQueue.map(({ idea, index }) => (
              <button
                key={`queue-${idea.id}`}
                type="button"
                onClick={() => {
                  setCurrentCardIndex(index);
                  setIsFlipped(false);
                }}
                className="rounded-squircle-sm px-[10px] py-[10px] text-left cursor-pointer"
                style={{
                  backgroundColor: palette.cardBg,
                  border: `1px solid ${palette.neutralBorder}`,
                  transition: 'all 0.24s cubic-bezier(0.22, 1, 0.36, 1)',
                }}
                onMouseEnter={(event) => {
                  event.currentTarget.style.backgroundColor = 'var(--accent-soft-bg)';
                  event.currentTarget.style.borderColor = 'var(--accent-soft-border)';
                }}
                onMouseLeave={(event) => {
                  event.currentTarget.style.backgroundColor = palette.cardBg;
                  event.currentTarget.style.borderColor = palette.neutralBorder;
                }}
              >
                <div className="flex items-center justify-between gap-[8px] mb-[6px]">
                  <p
                    className="type-caption"
                    style={{
                      color: palette.textFaint,
                    }}
                  >
                    {formatUi(`${String(index + 1).padStart(2, '0')} / ${idea.category.toLowerCase()}`)}
                  </p>
                  <p
                    className="type-caption"
                    style={{
                      color: palette.textFaint,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {formatUi(idea.estimatedTime)}
                  </p>
                </div>
                <p
                  className="type-heading-sm"
                  style={{
                    color: palette.textSoft,
                    maxWidth: '16ch',
                  }}
                >
                  {formatNarrative(idea.title)}
                </p>
              </button>
            ))}
            </div>
          </div>
        </motion.section>

        <motion.aside
          className="rounded-squircle-xl p-[12px] overflow-y-auto"
          initial={!cardsLoaded ? { opacity: 0, x: 10 } : false}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: cardsLoaded ? 0.42 : 0.2, ease: [0.22, 1, 0.36, 1] }}
          style={{
            backgroundColor: palette.sectionBg,
            border: `1px solid ${palette.neutralBorder}`,
          }}
        >
          <div
            className="rounded-squircle-sm p-[11px]"
            style={{ backgroundColor: palette.cardBgStrong, border: `1px solid ${palette.strongBorder}` }}
          >
            <div className="flex items-start justify-between gap-[8px]">
              <div>
                <p
                  className="type-caption"
                style={{
                  color: palette.textFaint,
                }}
                >
                  {formatUi('idea sheet')}
                </p>
                <p
                  className="type-heading-md type-flow mt-[6px]"
                style={{
                    color: palette.text,
                    maxWidth: '14ch',
                  }}
                >
                  {formatNarrative(currentIdea.title)}
                </p>
              </div>

              <button
                type="button"
                aria-label="Copy current idea"
                onClick={handleCopy}
                className="type-ui h-[32px] w-[88px] rounded-squircle-sm px-[8px] inline-flex items-center justify-center gap-[5px] cursor-pointer shrink-0"
                style={{
                  backgroundColor: copied
                    ? 'var(--accent-soft-bg)'
                    : palette.neutralButtonBg,
                  border: copied
                    ? '1px solid var(--accent-soft-border)'
                    : `1px solid ${palette.strongBorder}`,
                  color: copied ? 'var(--color-accent)' : palette.textSoft,
                  transition: 'all 0.25s cubic-bezier(0.22, 1, 0.36, 1)',
                }}
              >
                {copied ? <Check className="w-[13px] h-[13px]" /> : <Copy className="w-[13px] h-[13px]" />}
                {formatUi(copied ? 'done' : 'copy')}
              </button>
            </div>
          </div>

          <div className="mt-[10px] grid grid-cols-3 gap-[6px]">
            <div
              className="rounded-squircle-sm px-[8px] py-[7px]"
              style={{ backgroundColor: palette.cardBg, border: `1px solid ${palette.neutralBorder}` }}
            >
              <p
                className="type-caption"
                style={{
                  color: palette.textFaint,
                }}
              >
                {formatUi('category')}
              </p>
              <p
                className="type-ui"
                style={{
                  marginTop: '2px',
                  color: 'var(--color-accent)',
                }}
              >
                {formatUi(currentIdea.category)}
              </p>
            </div>
            <div
              className="rounded-squircle-sm px-[8px] py-[7px]"
              style={{ backgroundColor: palette.cardBg, border: `1px solid ${palette.neutralBorder}` }}
            >
              <p
                className="type-caption"
                style={{
                  color: palette.textFaint,
                }}
              >
                {formatUi('duration')}
              </p>
              <p
                className="type-ui"
                style={{
                  marginTop: '2px',
                  color: palette.textSoft,
                }}
              >
                {formatUi(currentIdea.estimatedTime)}
              </p>
            </div>
            <div
              className="rounded-squircle-sm px-[8px] py-[7px]"
              style={{ backgroundColor: palette.cardBg, border: `1px solid ${palette.neutralBorder}` }}
            >
              <p
                className="type-caption"
                style={{
                  color: palette.textFaint,
                }}
              >
                {formatUi('outputs')}
              </p>
              <p
                className="type-ui"
                style={{
                  marginTop: '2px',
                  color: palette.textSoft,
                }}
              >
                {formatUi(String(currentIdea.outputs.length))}
              </p>
            </div>
          </div>

          <div
            className="mt-[10px] rounded-squircle-sm p-[10px]"
            style={{ backgroundColor: palette.cardBg, border: `1px solid ${palette.neutralBorder}` }}
          >
            <p
              className="type-caption"
              style={{
                color: palette.textFaint,
                marginBottom: '6px',
              }}
            >
              {formatUi('objective')}
            </p>
            <p
              className="type-body-sm type-flow"
              style={{
                color: palette.textSoft,
              }}
            >
              {formatNarrative(currentIdea.objective)}
            </p>
          </div>

          <div className="mt-[10px]">
            <p
              className="type-caption"
              style={{
                color: 'var(--color-accent)',
                marginBottom: '6px',
              }}
            >
              {formatUi('deliverables')}
            </p>
            <div className="space-y-[6px]">
              {currentIdea.outputs.map((output, index) => (
                <div
                  key={`${currentIdea.id}-output-${index}`}
                  className="rounded-squircle-xs px-[8px] py-[7px]"
                  style={{
                    backgroundColor: palette.cardBg,
                    border: `1px solid ${palette.neutralBorder}`,
                  }}
                >
                  <p
                    className="type-body-sm type-flow"
                    style={{
                      color: palette.textSoft,
                    }}
                  >
                    {formatNarrative(`${index + 1}. ${output}`)}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-[10px]">
            <p
              className="type-caption"
              style={{
                color: 'var(--color-accent)',
                marginBottom: '6px',
              }}
            >
              {formatUi('constraints')}
            </p>
            <div className="space-y-[6px]">
              {currentIdea.constraints.map((constraint, index) => (
                <p
                  key={`${currentIdea.id}-constraint-${index}`}
                  className="type-body-sm type-flow rounded-squircle-xs px-[8px] py-[7px]"
                  style={{
                    backgroundColor: palette.cardBg,
                    border: `1px solid ${palette.neutralBorder}`,
                    color: palette.textSoft,
                  }}
                >
                  {formatNarrative(`${index + 1}. ${constraint}`)}
                </p>
              ))}
            </div>
          </div>

          <div className="mt-[10px]">
            <p
              className="type-caption"
              style={{
                color: 'var(--color-accent)',
                marginBottom: '6px',
              }}
            >
              {formatUi('try with effects')}
            </p>
            <div className="grid grid-cols-1 gap-[6px]">
              {currentIdeaSuggestions.map((suggestion) => (
                <button
                  key={`${currentIdea.id}-${suggestion.tool}-${suggestion.effect}`}
                  type="button"
                  onClick={() => handleActivateSuggestion(suggestion)}
                  className="w-full text-left rounded-squircle-xs px-[9px] py-[8px] cursor-pointer"
                  style={{
                    backgroundColor: palette.cardBg,
                    border: `1px solid ${palette.neutralBorder}`,
                    transition: 'all 0.24s cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                  onMouseEnter={(event) => {
                    event.currentTarget.style.backgroundColor = 'var(--accent-soft-bg)';
                    event.currentTarget.style.borderColor = 'var(--accent-soft-border)';
                  }}
                  onMouseLeave={(event) => {
                    event.currentTarget.style.backgroundColor = palette.cardBg;
                    event.currentTarget.style.borderColor = palette.neutralBorder;
                  }}
                >
                  <div className="flex items-start justify-between gap-[10px]">
                    <div className="min-w-0">
                      <div className="flex items-center gap-[6px] flex-wrap">
                        <span
                          className="type-caption inline-flex items-center h-[20px] rounded-squircle-xs px-[7px]"
                          style={{
                            backgroundColor: palette.cardBgStrong,
                            border: `1px solid ${palette.strongBorder}`,
                            color: palette.textMuted,
                          }}
                        >
                          {formatUi(suggestion.tool)}
                        </span>
                        <span
                          className="type-body-sm"
                          style={{
                            color: palette.text,
                          }}
                        >
                          {formatNarrative(getSuggestionLabel(suggestion))}
                        </span>
                      </div>
                      <p
                        className="type-body-sm type-flow mt-[5px]"
                        style={{
                          color: palette.textMuted,
                        }}
                      >
                        {formatNarrative(suggestion.note)}
                      </p>
                    </div>
                    <span
                      className="type-caption inline-flex items-center gap-[4px] shrink-0"
                      style={{
                        color: 'var(--color-accent)',
                      }}
                    >
                      {formatUi('open')}
                      <ArrowUpRight size={12} strokeWidth={1.8} />
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </motion.aside>
      </div>
    </div>
  );
}
