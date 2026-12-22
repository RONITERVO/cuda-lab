import type { RampCopilotScript, StandaloneCopilotClip } from '../types';

export const TEACHER_VOICE = 'Kore';
export const TEACHER_DIRECTION =
  'Warm, clear, encouraging master teacher explaining a fascinating idea simply and vividly, with natural pacing and quiet confidence';

export const GLOBAL_CLIPS: StandaloneCopilotClip[] = [
  {
    id: 'home.welcome',
    scene: 'home',
    title: 'Welcome to CUDA Lab',
    direction: TEACHER_DIRECTION,
    text: 'Welcome to CUDA Lab. I am your voice copilot, here to explain every GPU idea like a simple physical toy before we connect it to real silicon. You never have to type a single word — just tap a choice or touch the hardware.',
  },
  {
    id: 'home.what-is-gpu',
    scene: 'home',
    title: 'What Is a GPU, Explained Simply',
    direction: TEACHER_DIRECTION,
    text: 'Picture painting a giant fence with two million boards. A CPU is four super-fast master painters, while a GPU is ten thousand helpers each holding their own brush. When everyone can paint their own board at the same time, the thousand helpers finish in a blink.',
  },
  {
    id: 'home.how-it-works',
    scene: 'home',
    title: 'How Your Interactive Labs Work',
    direction: TEACHER_DIRECTION,
    text: 'Every lab puts a live hardware machine in your hands across three quick steps: Discover how it works, Break it on purpose to see the trap, then Master the fix. Whenever something turns red or feels tricky, I will jump in right away and walk you through it.',
  },
  {
    id: 'global.sass',
    scene: 'global',
    title: 'What GPU SASS Assembly Means',
    direction: TEACHER_DIRECTION,
    text: 'CUDA C plus plus is the recipe we write for humans, while SASS is the exact list of tiny robot movements the GPU chip actually performs. Tap any SASS line to see which part of the chip runs it and how many clock ticks it costs.',
  },
  {
    id: 'global.roofline',
    scene: 'global',
    title: 'Reading the Roofline Speed Limit',
    direction: TEACHER_DIRECTION,
    text: 'Think of the Roofline chart like two speed limits at a lemonade stand. The slanted ramp on the left means your garden hose cannot pour data fast enough, and the flat ceiling on the right means your blenders are spinning at top speed.',
  },
  {
    id: 'global.multigpu',
    scene: 'global',
    title: 'Why Different GPUs Shift the Limits',
    direction: TEACHER_DIRECTION,
    text: 'Swapping between a laptop 4060, a desktop 4090, and a datacenter H100 changes both the width of the memory hose and the size of the on-chip workbench. Watch how the exact same code hits totally different ceilings on different chips.',
  },
];

export const RAMP_SCRIPTS: RampCopilotScript[] = [
  {
    rampId: 'ramp-bytes',
    eli5: 'Imagine memory is a long street of tiny mailboxes, one byte wide. A normal decimal number, called a float, is four mailboxes wide, and the GPU delivery truck always picks up a whole block of thirty-two floats — one hundred twenty-eight bytes — in one scoop.',
    guide: 'Tap a few numbered slots across the four thirty-two-byte sectors, then flip from four-byte floats to two-byte half numbers. Notice how packing smaller numbers lets twice as many ride inside the exact same one-hundred-twenty-eight-byte delivery box.',
  },
  {
    rampId: 'ramp-pointers',
    eli5: 'A pointer is just a house number telling you where a row of lockers begins. When you ask for item number four, the chip starts at that first locker and walks four float-sized steps — sixteen bytes — down the hallway.',
    guide: 'Drag the index slider or tap different lockers in the grid, then try switching the base address button. No matter where the row starts, slot I always lives at the start address plus I times four bytes.',
  },
  {
    rampId: 'ramp-matmul',
    eli5: 'Multiplying two grids of numbers sounds fancy, but each square in the answer is just a handshake between one horizontal row on the left and one vertical column on the right. Pair them up finger by finger, multiply each pair, and add them into one bucket.',
    guide: 'Tap any square inside Matrix C on the right, then click through K equals zero, one, and two. Watch the highlighted row in A and column in B step together as their three pairs add up into that single output square.',
  },
  {
    rampId: 'ramp-floats',
    eli5: 'Every computer decimal splits its bits between two jobs: exponent bits choose how gigantic or tiny the number can get, while mantissa bits choose how fine and detailed it is — like choosing between a telescope and a magnifying glass.',
    guide: 'Tap eighty thousand while FP16 is selected and watch it spill over into Infinity because five exponent bits top out at sixty-five thousand five hundred four. Then tap BF16 to see how eight exponent bits keep huge AI sums safe.',
  },
  {
    rampId: 'ramp-bits',
    eli5: 'Because thirty-two is a clean power of two, the GPU never wastes time doing long division to group threads. It simply looks at the right five binary switches to find your seat inside a warp, and the left switches to find which warp bus you are on.',
    guide: 'Tap the glowing ones and zeros to flip individual binary switches, or try preset thread thirty-one versus thirty-two. Notice how flipping any right-hand blue bit changes your lane and memory bank, while yellow bits jump straight to a new warp.',
  },
  {
    rampId: 'ramp-pipe',
    eli5: 'Picture a long water slide. Latency is how long you wait for the very first splash to reach the bottom pool, while bandwidth is how wide the slide is once a steady stream of riders comes pouring out.',
    guide: 'Start with one lonely packet to see why a four-hundred-cycle pipe feels painfully slow. Now tap one thousand twenty-four or eight thousand packets and widen the pipe slider — once the pipe is full, data pours out every single cycle.',
  },
];
