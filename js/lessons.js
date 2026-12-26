// js/lessons.js — the course: 5 modules, 15 lessons, 91 steps.
//
// Everything here is plain data. A lesson is:
//   { id, title, subtitle, minutes, level, diagramLabel, learn[3],
//     steps[ { title, short, body, takeaway, remember?, views[ ... ] } ],
//     takeaways[3], quiz: { q, a } }
// Views are declarative objects rendered by js/views.js (see VIEW_KINDS there).
// tests/validate-data.mjs checks the schema, the word counts and every view.
//
// All wording is original; numbers are typical, illustrative values for a
// present-day laptop unless the text says otherwise.

export const MODULES = [
  { id: 'bits', index: '01', name: 'Bits & numbers', lessons: ['binary-numbers', 'encoding-data'] },
  { id: 'cpu', index: '02', name: 'Inside the CPU', lessons: ['logic-gates', 'cpu-cycle', 'machine-code', 'cpu-caches'] },
  { id: 'memory', index: '03', name: 'Memory', lessons: ['memory-hierarchy', 'ram-and-addresses'] },
  { id: 'storage', index: '04', name: 'Storage', lessons: ['disks-and-ssds', 'filesystems'] },
  { id: 'os', index: '05', name: 'Programs & the OS', lessons: ['compiling-running', 'processes-threads', 'kernel-syscalls', 'interrupts', 'putting-it-together'] },
];

export const LESSONS = [
  // =========================================================================
  // MODULE 01 — BITS & NUMBERS
  // =========================================================================
  {
    id: 'binary-numbers',
    title: "It's All Bits",
    subtitle: 'Why computers count with two digits, and what a fixed-width number really is.',
    minutes: 6,
    level: 'Core',
    diagramLabel: 'Binary number diagrams',
    learn: [
      'Why hardware prefers two states to ten',
      'How place values turn a pattern of bits into a number',
      'What overflow and two’s complement are, and why they exist',
    ],
    steps: [
      {
        title: 'Two states, on and off',
        short: 'Two states',
        body: 'A transistor is either conducting or it is not; a wire is either charged or it is not. Wire up millions of those switches and you get two reliable symbols: 0 and 1. Why not ten voltage levels? Because a little electrical noise nudges a ten-level signal into the wrong digit, while telling **off** from **on** survives a surprising amount of noise.',
        takeaway: 'Two states are cheap, small and noise-tolerant; every richer value is built from patterns of them. The cost is that it takes more digits to say the same number.',
        remember: 'More levels per switch means more to go wrong. Two levels is the reliable minimum.',
        views: [
          { kind: 'circuit', variant: 'switch', on: false, note: 'Gate at 0 V: the channel between source and drain stays open. Nothing flows.' },
          { kind: 'circuit', variant: 'switch', on: true, note: 'Gate high: the channel conducts and the drain sees the source. That is a 1.' },
        ],
      },
      {
        title: 'Counting with light switches',
        short: 'Counting 0–7',
        body: 'Read three switches as a number, with the right-hand one worth 1, the middle worth 2 and the left worth 4. Start at 000 and count: 001, 010, 011, 100. Every time the right-hand bit runs out of room it flips back to 0 and the next bit flips once. Flip the switches below and watch the chips follow.',
        takeaway: 'Binary counting is ordinary counting with a carry at two instead of ten. It only feels strange because we have ten fingers.',
        remember: 'Each bit flips half as often as the one to its right.',
        views: [
          { kind: 'bits', bits: '101', editable: true, hint: 'Flip the bits. 101 is 5: one 4, no 2, one 1.', note: 'A 3-bit counter can show 8 values, 0 through 7.' },
          { kind: 'cells', rows: [{ label: 'Counting from 0 to 7', cells: [
            { label: '0', value: '000' }, { label: '1', value: '001' }, { label: '2', value: '010' }, { label: '3', value: '011' },
            { label: '4', value: '100', state: 'on' }, { label: '5', value: '101' }, { label: '6', value: '110' }, { label: '7', value: '111' },
          ] }] },
        ],
      },
      {
        title: 'Place values',
        short: 'Place values',
        body: 'Each position doubles: 1, 2, 4, 8, 16, 32, 64, 128. To read a pattern, add the place values of the bits that are 1. So `10101010` is 128 + 32 + 8 + 2 = **170**, or 0xAA in hex. A general rule: **n** bits have 2^**n** patterns, numbered 0 to 2^**n** − 1.',
        takeaway: 'Place value is the whole game: a pattern means a number only because every position has a fixed weight. Wider words mean bigger numbers, never more precision.',
        remember: '8 bits → 256 patterns → 0 to 255. 32 bits → 0 to 4,294,967,295.',
        views: [
          { kind: 'bits', bits: '10101010', highlight: [0, 2, 4, 6], note: 'The 1 bits sit at place values 128, 32, 8 and 2. Add them: 170.' },
          { kind: 'costchips', items: [
            { label: '8 bits', value: '256 patterns' },
            { label: 'largest byte', value: '255 = 2^8 − 1' },
            { label: 'hex shortcut', value: '4 bits = one hex digit' },
            { label: '10101010', value: '0xAA = 170', tone: 'accent' },
          ] },
        ],
      },
      {
        title: 'One byte, 256 values',
        short: 'One byte',
        body: 'Eight switches in a row make a **byte**. A byte holds 256 distinct patterns, numbered 0 to 255, and two hex digits write it exactly (`00` to `FF`). Memory is priced and addressed per byte; every character, colour component and machine instruction is a sequence of bytes. When a spec says "32-bit", it means four bytes handled as one number.',
        takeaway: 'The byte is the common unit because eight bits cleanly covers the alphabet, two hex digits and every addressable cell. Its price is a hard ceiling of 255 per cell.',
        views: [
          { kind: 'bits', bits: '11111111', editable: true, hint: 'All eight bits on: 255. Flip one off to subtract its place value.', note: 'The largest unsigned byte.' },
          { kind: 'costchips', items: [
            { label: '1 byte', value: '8 bits' },
            { label: 'unsigned range', value: '0 – 255' },
            { label: 'in hex', value: '00 – FF' },
            { label: 'in binary', value: '00000000 – 11111111' },
          ] },
        ],
      },
      {
        title: 'Fixed width and overflow',
        short: 'Overflow',
        body: 'In an 8-bit cell, 255 + 1 wraps to 0, because the carry out of the top bit has nowhere to go. The hardware is not malfunctioning; the width is finite. A 32-bit unsigned counter rolls over after 4,294,967,295, and a 32-bit signed one at 2,147,483,647. Plenty of real outages trace back to code that assumed it never would.',
        takeaway: 'Fixed width makes arithmetic fast and predictable, but the wrap is silent. Choose widths deliberately and check the inputs that feed them.',
        remember: '255 + 1 = 0 in a byte. The carry is dropped, not reported.',
        views: [
          { kind: 'bits', bits: '00000000', signed: false, note: 'After 11111111 + 1: the top carry is dropped and the byte reads 0.' },
          { kind: 'cells', rows: [{ label: '8-bit wrap-around', cells: [
            { label: '254', value: '11111110' },
            { label: '255', value: '11111111' },
            { label: '+1', value: '1 00000000', state: 'warn' },
            { label: 'stored', value: '00000000', state: 'on' },
            { label: 'then', value: '00000001' },
          ], note: 'Nine bits of answer, eight bits of room: the leftmost 1 falls off the end.' }] },
        ],
      },
      {
        title: 'Two’s complement',
        short: 'Two’s complement',
        body: 'How do you store a negative number with only bits? Give the top bit a negative weight: −128 for a byte, −2,147,483,648 for a 32-bit int. The recipe is **flip every bit, then add one**: +5 is `00000101`, flipped is `11111010`, plus one is `11111011` = −5. All ones is −1. Best of all, the same adder handles signed and unsigned sums.',
        takeaway: 'Two’s complement costs one bit of range and saves an entire subtract circuit. The price is an asymmetric range: −128 fits in a byte, +128 does not.',
        remember: 'Flip all bits, add one. −1 is all ones.',
        views: [
          { kind: 'bits', bits: '11111011', signed: true, note: '11111011: unsigned 251, signed −5.' },
          { kind: 'cells', rows: [{ label: 'Making −5 from +5', cells: [
            { label: '+5', value: '0000 0101' },
            { label: 'flip', value: '1111 1010', state: 'warn' },
            { label: 'add 1', value: '1111 1011', state: 'on' },
            { label: '= −5', value: '−5' },
          ] }] },
        ],
      },
    ],
    takeaways: [
      'Two physical states give cheap, reliable storage; every number is a pattern of them, not a quantity stored directly.',
      'Place value plus a fixed width defines both the range and the wrap-around point; widen or check before either one bites.',
      'Two’s complement lets one adder do signed and unsigned arithmetic, trading one bit of positive range for simpler, faster hardware.',
    ],
    quiz: {
      q: 'An 8-bit unsigned counter holds `11111111`. What does it read after one more increment, and what would a 9-bit counter read instead?',
      a: 'The 8-bit counter reads `00000000` (0): the carry out of bit 7 is dropped. A 9-bit counter has room for that carry, so it reads `100000000` (256).',
    },
  },

  {
    id: 'encoding-data',
    title: 'Everything Is Bytes',
    subtitle: 'Integers, floats, text, pixels and sound are all agreements about what a pattern of bits means.',
    minutes: 7,
    level: 'Core',
    diagramLabel: 'Data encoding diagrams',
    learn: [
      'How the same bytes read differently as integers and as floats',
      'How text became ASCII, Unicode and UTF-8',
      'How images and sound are stored as numbers, and why formats are conventions',
    ],
    steps: [
      {
        title: 'Integers are bit patterns',
        short: 'Integers',
        body: 'An integer is a bit pattern plus an interpretation. `00101010` reads as 42 if you treat it as an unsigned byte; read it as signed and it still is 42, but `11010110` would be −42. Width and signedness decide the range: an 8-bit signed integer spans −128 to 127, a 32-bit one about ±2.1 billion.',
        takeaway: 'The bits do not know what they mean; the type tells the arithmetic how wide the cell is and where the sign sits. Mixing widths without converting is where bugs enter.',
        views: [
          { kind: 'bits', bits: '00101010', signed: true, note: 'One byte, read as a signed 8-bit integer: 42.' },
          { kind: 'costchips', items: [
            { label: 'int8', value: '−128 … 127' },
            { label: 'uint8', value: '0 … 255' },
            { label: 'int32', value: '±2.1 billion' },
            { label: 'int32 max + 1', value: 'wraps to −2,147,483,648', tone: 'warn' },
          ] },
        ],
      },
      {
        title: 'Floats are approximations',
        short: 'Floats',
        body: 'A 64-bit `double` splits its bits into a sign (1), an exponent (11) and a fraction (52), and evaluates ±1.fraction × 2^exponent. That buys a colossal range — about 10^±308 — with roughly 15 to 17 significant decimal digits. Most decimals, 0.1 and 0.2 included, have no exact finite binary form, so the nearest representable value is stored instead.',
        takeaway: 'Floating point trades exactness for range. The stored number is the closest one the format can hold; it is almost never the decimal you typed.',
        remember: '1 sign + 11 exponent + 52 fraction = 64 bits for a double.',
        views: [
          { kind: 'bits', bits: '00111101110011001100110011001101', place: false, note: 'The number 0.1 as a 32-bit float (0x3DCCCCCD). The tail repeats because 0.1 is a repeating fraction in base 2.' },
          { kind: 'costchips', items: [
            { label: 'sign', value: '1 bit' },
            { label: 'exponent', value: '11 bits' },
            { label: 'fraction', value: '52 bits' },
            { label: 'significant digits', value: '~15–17 decimal', tone: 'accent' },
          ] },
        ],
      },
      {
        title: 'Why 0.1 + 0.2 isn’t 0.3',
        short: '0.1 + 0.2',
        body: 'Each constant is rounded to the nearest double before the addition, and the sum is rounded again. The result is 0.30000000000000004, while the double nearest 0.3 is 0.29999999999999999. The gap is about 5.5 × 10^-17 — invisible on any screen, big enough to make `0.1 + 0.2 === 0.3` false. Compare with a tolerance, or count money in integer cents.',
        takeaway: 'Never test floats with equality. The rounding error is tiny in value and huge in consequence: compare within an epsilon, or stay in integers.',
        remember: '0.1 + 0.2 === 0.30000000000000004 in every IEEE 754 language.',
        views: [
          { kind: 'costchips', items: [
            { label: '0.1 stored as', value: '0.1000000000000000055…' },
            { label: '0.2 stored as', value: '0.2000000000000000111…' },
            { label: 'their sum', value: '0.30000000000000004', tone: 'bad' },
            { label: '0.3 stored as', value: '0.2999999999999999889…', tone: 'good' },
          ] },
          { kind: 'code', label: 'In JavaScript (and the same in C, Java, Python…)', wrap: true, lines: [
            '0.1 + 0.2 === 0.3                 // false',
            'Math.abs(0.1 + 0.2 - 0.3) < 1e-9  // true  → compare with a tolerance',
            '(0.1 + 0.2).toFixed(2)            // "0.30"',
            'Math.round(0.1 * 100) + Math.round(0.2 * 100)  // 30 → work in cents',
          ] },
        ],
      },
      {
        title: 'Text: ASCII, then Unicode',
        short: 'Text & UTF-8',
        body: 'ASCII mapped 128 codes onto letters with 7 bits: 65 is `A`, 97 is `a`, 48 is `0`. Unicode later gave every script’s characters a number, called a code point (over 1.1 million are assigned). UTF-8 writes them in 1 to 4 bytes: ASCII bytes are already valid UTF-8, `é` takes two, `€` three, `😀` four.',
        takeaway: 'UTF-8 keeps English at one byte per character and still covers every script, at the price of variable width: the fifth character is not at offset five.',
        remember: 'UTF-8: 1 byte for ASCII, up to 4 bytes for the rest.',
        views: [
          { kind: 'bits', bits: '01000001', note: '0x41 = 65 = the letter A in ASCII and in UTF-8.' },
          { kind: 'cells', rows: [{ label: 'The same Unicode code points in UTF-8', cells: [
            { label: 'a · U+0061', value: '61 · 1 byte' },
            { label: 'é · U+00E9', value: 'C3 A9 · 2 bytes' },
            { label: '€ · U+20AC', value: 'E2 82 AC · 3 bytes' },
            { label: '😀 · U+1F600', value: 'F0 9F 98 80 · 4 bytes', state: 'on' },
          ] }] },
        ],
      },
      {
        title: 'Pictures are grids of numbers',
        short: 'Pixels',
        body: 'A pixel is three brightness values — red, green and blue — one byte each. A 1920 × 1080 frame is 2,073,600 pixels, so about 6 MB raw, and 60 frames per second would need over 370 MB/s before compression. `#2563EB` is just three numbers: 37, 99, 235. PNG, JPEG and video codecs exist to make those numbers smaller to store',
        takeaway: 'Raw pixels are simple and quick to draw but expensive to store and move; compression trades processor time for bandwidth, and the trade is tuned per format.',
        remember: 'width × height × 3 bytes for one uncompressed RGB frame.',
        views: [
          { kind: 'bits', bits: '001001010110001111101011', place: false, note: 'One pixel: R = 0x25 (37), G = 0x63 (99), B = 0xEB (235) → #2563EB.' },
          { kind: 'costchips', items: [
            { label: '1920 × 1080', value: '2,073,600 pixels' },
            { label: '× 3 bytes', value: '≈ 6 MB per frame', tone: 'accent' },
            { label: 'at 60 fps', value: '≈ 373 MB/s', tone: 'warn' },
            { label: 'one pixel', value: '#2563EB = 37, 99, 235' },
          ] },
        ],
      },
      {
        title: 'Sound, and formats as conventions',
        short: 'Sound & formats',
        body: 'A microphone samples air pressure tens of thousands of times per second: CD audio takes 44,100 samples per second at 16 bits each, across two channels — about 176 KB per second. None of this meaning lives in the bytes. A file header, a schema or a `Content-Type` header tells the next program how to read them, and every boundary needs to agree.',
        takeaway: 'Bytes carry no type, only a convention. Conventions are cheap, fast and everywhere — and every hand-off between two programs is a chance for them to disagree.',
        remember: 'A byte is only a number until a convention says what it means.',
        views: [
          { kind: 'costchips', items: [
            { label: 'sample rate', value: '44,100 per second' },
            { label: 'bits per sample', value: '16' },
            { label: 'channels', value: '2 (stereo)' },
            { label: 'data rate', value: '≈ 176 KB/s' },
          ] },
          { kind: 'annotation', items: [
            { label: 'PNG', text: 'Starts with the bytes 89 50 4E 47 — “.PNG” — then chunked, compressed pixels.', tone: 'accent' },
            { label: 'WAV', text: 'Starts with “RIFF”, then a header declaring sample rate, channels and bit depth.', tone: 'warn' },
            { label: 'JSON', text: 'Text in UTF-8 with a grammar; every value’s type is written next to it.', tone: 'good' },
          ] },
        ],
      },
    ],
    takeaways: [
      'A bit pattern means nothing on its own: width, signedness and format turn it into an integer, a float, a letter or a colour.',
      'Floats are nearest-representable approximations; use tolerances for comparison and integers for money.',
      'Text, images and audio all reduce to bytes plus a convention — UTF-8, RGB triplets, PCM samples — and boundaries must agree on it.',
    ],
    quiz: {
      q: 'Why does a 64-bit `double` store 0.1 as 0.1000000000000000055…? And why is `0.1 + 0.2 === 0.3` still `false`?',
      a: '0.1 in binary is a repeating fraction (0.0001100110011…), so the format keeps the nearest value it can represent with 52 fraction bits. Adding two rounded values and rounding again lands on 0.30000000000000004, one representable step away from the double nearest 0.3.',
    },
  },

  // =========================================================================
  // MODULE 02 — INSIDE THE CPU
  // =========================================================================
  {
    id: 'logic-gates',
    title: 'From Transistors to Adders',
    subtitle: 'Six steps from a voltage-controlled switch to a 64-bit ADD instruction.',
    minutes: 7,
    level: 'Core',
    diagramLabel: 'Logic gate and adder schematics',
    learn: [
      'How a transistor behaves as a switch and why gates follow from it',
      'What AND, OR, NOT and XOR compute',
      'How half and full adders combine into a 64-bit adder, and what sets its speed',
    ],
    steps: [
      {
        title: 'A switch run by voltage',
        short: 'Transistor',
        body: 'A transistor is a valve with no moving parts. Voltage on the **gate** opens a channel between **source** and **drain**: gate high, current flows; gate low, it does not. One switch is built from a few decades of atoms, flips in picoseconds, and draws almost no power when it is off. That is the only active part a CPU has.',
        takeaway: 'One tiny, fast, mostly-off switch is the foundation. Every logic function above it is just wiring choices: series, parallel, and how outputs are tapped.',
        views: [
          { kind: 'circuit', variant: 'switch', on: false, note: 'Gate low: the switch is open. The drain is cut off from the source.' },
          { kind: 'circuit', variant: 'switch', on: true, note: 'Gate high: the switch closes. The drain sees the source, and we call that a 1.' },
        ],
      },
      {
        title: 'AND, OR, NOT',
        short: 'AND · OR · NOT',
        body: 'Put two switches in series and the lamp lights only when both are closed: **AND**. Put them in parallel: **OR**. Tap the opposite of a signal: **NOT**. Those three are enough to build any truth table, and therefore any arithmetic circuit. Real chips mostly prefer NAND or NOR, because one CMOS gate type is cheaper to manufacture than three.',
        takeaway: 'A tiny set of universal gates keeps manufacturing simple and regular; the cost is that every wanted function needs a few gates composed together.',
        remember: 'Series = AND. Parallel = OR. Invert = NOT.',
        views: [
          { kind: 'circuit', variant: 'gates', a: false, b: true, note: 'A = 0, B = 1: AND = 0, OR = 1, NOT A = 1.' },
          { kind: 'circuit', variant: 'gates', a: true, b: true, note: 'A = 1, B = 1: AND = 1, OR = 1, NOT A = 0.' },
        ],
      },
      {
        title: 'XOR spots a difference',
        short: 'XOR',
        body: '**XOR** outputs 1 only when its two inputs differ. That makes it a difference detector — exactly the test the low bit of a binary sum needs. When you add 1 and 0 the low bit is 1; when you add 1 and 1 the low bit is 0 and a carry is produced. The carry is simply AND: both inputs were 1.',
        takeaway: 'XOR is the sum bit and AND is the carry bit. Two familiar gates turn into arithmetic the moment you read their truth tables as numbers.',
        views: [
          { kind: 'circuit', variant: 'xor', a: true, b: false, note: 'Inputs differ → SUM = 1.' },
          { kind: 'circuit', variant: 'xor', a: true, b: true, note: 'Inputs match → SUM = 0. The AND gate will report the carry.' },
        ],
      },
      {
        title: 'A half adder',
        short: 'Half adder',
        body: 'Wire XOR and AND to the same two inputs and you have a **half adder**: SUM = A XOR B, CARRY = A AND B. Feed it 1 and 1 and it gives SUM 0, CARRY 1 — that is 2 in binary. Notice the two gates settle in parallel, so the answer appears after one gate delay. What it cannot do is accept a carry from the bit on its right.',
        takeaway: 'A half adder is minimal and fast, but it only adds two bits. Any column that also receives a carry needs one more input.',
        remember: 'Half adder: SUM = A XOR B, CARRY = A AND B.',
        views: [
          { kind: 'circuit', variant: 'half', a: true, b: true, note: '1 + 1: SUM = 0, CARRY = 1. Read carry then sum: binary 10 = 2.' },
          { kind: 'circuit', variant: 'half', a: true, b: false, note: '1 + 0: SUM = 1, CARRY = 0.' },
        ],
      },
      {
        title: 'A full adder',
        short: 'Full adder',
        body: 'The **full adder** takes three inputs: A, B and the carry-in from the right. Two XOR gates produce the sum bit; two AND gates and an OR gate combine the carries. Try 1 + 1 + 1: XOR1 gives 0, XOR2 with carry-in gives 1, and the carry-out is 1 — binary 11, which is three. Every output waits for its inputs to arrive.',
        takeaway: 'Adding a third input makes a stage that can chain. The price is depth: the carry-out now depends on a longer path through gates before it is valid.',
        remember: 'Full adder = two half adders plus an OR for the carries.',
        views: [
          { kind: 'circuit', variant: 'full', a: true, b: true, cin: true, note: '1 + 1 + 1: SUM = 1, CARRY = 1 → 11 in binary = 3.' },
          { kind: 'circuit', variant: 'full', a: false, b: true, cin: true, note: '0 + 1 + 1: SUM = 0, CARRY = 1 → 10 in binary = 2.' },
        ],
      },
      {
        title: 'Sixty-four of them make an ADD',
        short: '64-bit adder',
        body: 'Chain 64 full adders, one per bit, each handing its carry-out to the next stage on the left. The carry **ripples** through: the top bit is not trustworthy until the carry has travelled through all 64 stages, so the circuit’s speed limit is that propagation delay. This adder — or a faster lookahead version of it — is what one `ADD` instruction runs.',
        takeaway: 'Ripple-carry adders are tiny and regular, but their delay grows with width. Faster adders (carry-lookahead, prefix trees) buy speed with extra gates and wires.',
        remember: 'One full adder per bit; 64 adders = one 64-bit ADD.',
        views: [
          { kind: 'circuit', variant: 'chain', hot: [0, 1, 2], note: 'The carry has reached bit 2. Bits 3 through 63 are still waiting.' },
          { kind: 'circuit', variant: 'chain', hot: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63], note: 'The carry has reached the last stage. Only now is the 64-bit result final.' },
        ],
      },
    ],
    takeaways: [
      'A transistor is a voltage-controlled switch; series, parallel and inversion give AND, OR and NOT, and those are enough for any logic.',
      'XOR plus AND is the whole idea of addition: a difference detector for the sum bit and a both-true test for the carry.',
      'Chaining full adders turns gate delays into arithmetic; width raises the worst-case delay, so faster adders trade area for speed.',
    ],
    quiz: {
      q: 'A full adder receives A = 1, B = 1 and carry-in = 0. What are its SUM and carry-out, and how did the two XOR gates produce them?',
      a: 'SUM = 0 and carry-out = 1 (binary 10, i.e. 2). The first XOR sees equal inputs (1, 1) and outputs 0; the second XOR adds that 0 to carry-in 0 and outputs 0. The AND of A and B is 1, so the OR gate sets carry-out to 1.',
    },
  },

  {
    id: 'cpu-cycle',
    title: 'Fetch, Decode, Execute',
    subtitle: 'The loop every processor runs billions of times a second.',
    minutes: 6,
    level: 'Core',
    diagramLabel: 'CPU floor plan and cycle diagrams',
    learn: [
      'What the PC, IR, control unit, ALU and register file each do',
      'How one instruction moves through fetch, decode and execute',
      'Why a branch makes the simple loop powerful, and why the loop is called dumb',
    ],
    steps: [
      {
        title: 'The floor plan',
        short: 'Floor plan',
        body: 'A CPU is a handful of named parts: **registers** hold values in use, the **ALU** does arithmetic, the **control unit** decides what happens next, the **PC** (program counter) holds the address of the next instruction, the **IR** holds the instruction being worked on, and **buses** connect everything. Memory sits off to the side. That is nearly the whole machine.',
        takeaway: 'A few registers, one ALU and a decision unit can run any program. The simplicity is the point: these parts are repeated or widened, not redesigned.',
        views: [
          { kind: 'cpu', phase: 'idle', active: [], pc: 0, ir: '—', regs: [0, 0, 0, 0], z: false, note: 'Meet the whole CPU. The highlighted part shows where the action is at each step.' },
        ],
      },
      {
        title: 'Fetch',
        short: 'Fetch',
        body: '**Fetch**: the PC holds the address of the next instruction. The CPU places it on the address bus, memory returns the instruction, and it lands in the instruction register. Our toy machine counts instruction slots — 0, 1, 2 — while a real chip fetches a whole chunk, often 4 or 8 bytes, and may already be fetching the next one in parallel.',
        takeaway: 'Fetch is a memory read per instruction. Caches and prefetching exist to keep this step from becoming the bottleneck.',
        remember: 'PC → bus → IR.',
        views: [
          { kind: 'cpu', phase: 'fetch', phaseNote: 'PC = 3 goes on the bus; the instruction at slot 3 travels back into IR.', active: ['pc', 'bus', 'ir'], pc: 3, ir: 'ADD R1, R2', regs: [0, 5, 7, 0], z: false, note: 'Fetch reads the instruction at the address in PC.' },
        ],
      },
      {
        title: 'Decode',
        short: 'Decode',
        body: '**Decode**: the control unit reads the opcode — the number that says which instruction this is — and works out what to switch on. `ADD R1, R2` means: read register 1, read register 2, ask the ALU to add them, write the result to register 1. Nothing has been calculated yet; the wiring is being chosen.',
        takeaway: 'Decoding is pattern matching on bits, fast and fixed. Simpler instruction formats decode faster; fixed-width, regular opcodes are a deliberate hardware convenience.',
        views: [
          { kind: 'cpu', phase: 'decode', phaseNote: 'Opcode ADD: read R1 and R2, route them to the ALU, write back to R1.', active: ['ir', 'cu'], pc: 3, ir: 'ADD R1, R2', regs: [0, 5, 7, 0], z: false, note: 'R1 holds 5 and R2 holds 7. The control unit selects them as ALU inputs.' },
        ],
      },
      {
        title: 'Execute',
        short: 'Execute',
        body: '**Execute**: the register file feeds its two values into the ALU, the ALU produces 12, and the result is written back to R1 in the same cycle. The zero flag updates as a side effect. A load or store uses the bus and memory here instead, and a jump skips the write-back entirely.',
        takeaway: 'One instruction touches different parts: arithmetic stays inside the core, while loads and stores leave it across the bus and pay the memory latency.',
        remember: 'ALU reads registers, writes a register, updates flags.',
        views: [
          { kind: 'cpu', phase: 'execute', phaseNote: 'R1 was 5, R2 is 7. The ALU adds them and R1 is overwritten with 12.', active: ['regs', 'alu', 'regs'], pc: 3, ir: 'ADD R1, R2', regs: [0, 12, 7, 0], z: false, alu: '5 + 7 = 12', aluSub: 'result → R1 · Z stays 0', note: 'Execute does the work and writes the result back.' },
        ],
      },
      {
        title: 'PC moves on',
        short: 'PC moves on',
        body: 'The last act of the cycle advances the program counter: normally **PC ← PC + 1**, so the next fetch reads the following slot. A branch is the one exception — it writes a different value into the PC, which is how loops and `if` statements happen. Then the loop starts over with the new address.',
        takeaway: 'Sequential code is the default; a branch is a planned change to the PC. Branches make the loop powerful, and make pipelining harder: the CPU must guess which address comes next.',
        views: [
          { kind: 'cpu', phase: 'execute', phaseNote: 'PC was 3; after the add it becomes 4 — the slot of the next instruction.', active: ['pc', 'cu'], pc: 4, ir: 'ADD R1, R2', regs: [0, 12, 7, 0], z: false, alu: '5 + 7 = 12', note: 'PC now points at slot 4. The next fetch will read that instruction.' },
        ],
      },
      {
        title: 'A very fast, very dumb loop',
        short: 'Loop again',
        body: 'A 3 GHz core completes about three billion cycles every second, and pipelining lets several instructions overlap like an assembly line. It is a very fast, very dumb loop: no intent, no understanding, just fetch, decode, execute, then fetch again. Every program, from a browser to a game, is a sequence of these steps.',
        takeaway: 'The CPU only does one small thing at a time, extremely quickly. Performance comes from keeping that loop fed — caches, branch prediction, wide execution — and from writing code that gives it room.',
        remember: 'Fetch → decode → execute → PC moves on → repeat.',
        views: [
          { kind: 'cpu', phase: 'fetch', phaseNote: 'Next instruction: back to the top for slot 4.', active: ['pc', 'bus', 'ir'], pc: 4, ir: 'next instruction…', regs: [0, 12, 7, 0], z: false, note: 'The whole cycle runs again billions of times a second.' },
          { kind: 'costchips', items: [
            { label: '3 GHz clock', value: '≈ 3 billion cycles / s' },
            { label: 'simple ALU instruction', value: '1 cycle' },
            { label: 'pipelining', value: 'several in flight at once' },
            { label: 'one CPU job', value: 'fetch · decode · execute' },
          ] },
        ],
      },
    ],
    takeaways: [
      'A CPU is a small set of parts: PC, IR, control unit, ALU, registers and buses; memory is reached through the bus.',
      'Every instruction repeats the same three acts — fetch from PC, decode the opcode, execute with the ALU or bus — then advances the PC.',
      'Branches work by writing the PC, and that is all control flow is. The loop is dumb and fast; keeping it fed is where performance comes from.',
    ],
    quiz: {
      q: 'In the floor plan above, which parts are active during `ADD R1, R2`, and how does the PC end up at the next instruction?',
      a: 'Fetch uses PC, bus, IR and memory; decode uses IR and the control unit; execute uses the register file and the ALU, then writes the result back to R1. After execute, the control unit increments the PC so the next fetch reads the following slot. If the instruction were a JMP, the PC would be set to the target address instead.',
    },
  },

  {
    id: 'machine-code',
    title: 'What Your Code Becomes',
    subtitle: 'Instructions are numbers, and a tiny program is just a list of them.',
    minutes: 7,
    level: 'Core',
    diagramLabel: 'Program trace diagrams',
    learn: [
      'How an instruction is encoded as an opcode plus operands',
      'How to read a running program as a sequence of small changes to registers and memory',
      'What compilers and interpreters actually do with source code',
    ],
    steps: [
      {
        title: 'Instructions are numbers',
        short: 'Instructions',
        body: 'Every instruction is a number. An opcode says which operation; operands say which registers, which constant or which memory address. Our toy instructions read like `ADD R1, R2`, but an assembler encodes each one as a fixed pattern of bits and stores it next to the other instructions. An instruction is usually just another word in memory.',
        takeaway: 'Readable assembly is one-to-one with machine code. The readable form is a convenience for humans; nothing about it is kept in memory once assembled.',
        views: [
          { kind: 'code', label: 'One instruction, split into fields', wrap: true, lines: [
            'STORE [100], R1',
            '│       │     └── source register: R1',
            '│       └──────── address: 100  (0x0064)',
            '└──────────────── opcode: STORE  (say 0b101)',
          ] },
          { kind: 'costchips', items: [
            { label: 'opcode', value: 'which operation' },
            { label: 'operand', value: 'register · constant · address' },
            { label: 'on x86-64', value: '1–15 bytes per instruction' },
            { label: 'in our toy machine', value: 'one slot per instruction' },
          ] },
        ],
      },
      {
        title: 'Trace: LOAD R1, 5',
        short: 'LOAD R1, 5',
        body: 'Trace a four-instruction program. At PC = 0, `LOAD R1, 5` puts the constant 5 into register R1 (the playground spells this `MOV R1, 5`; there, `LOAD` means read from memory). When the step finishes, R1 holds 5 and the PC points at slot 1. Nothing else in the machine has changed.',
        takeaway: 'A step is exactly: read the instruction at PC, change one or two cells, move the PC. Nothing changes that the instruction did not name.',
        views: [
          { kind: 'code', label: 'program.asm', active: 0, numbers: [0, 1, 2, 3], lines: ['LOAD R1, 5', 'ADD  R1, R1', 'STORE [100], R1', 'HALT'] },
          { kind: 'cells', rows: [
            { label: 'registers', cells: [{ label: 'PC', value: '1' }, { label: 'R1', value: '5', state: 'on' }, { label: 'R2', value: '0' }, { label: 'R3', value: '0' }] },
            { label: 'memory', cells: [{ label: 'mem[100]', value: '0' }, { label: '…', value: '—' }] },
          ] },
        ],
      },
      {
        title: 'Trace: ADD R1, R1',
        short: 'ADD R1, R1',
        body: 'PC = 1 points at `ADD R1, R1`. The ALU reads R1 twice — 5 and 5 — adds them, and writes 10 back to R1. The zero flag stays 0 because 10 is not zero. In a real CPU this whole step is one instruction, taking about a nanosecond; here we can look at every intermediate state.',
        takeaway: 'Arithmetic is register-to-register and fast. The same register may appear as both source and destination, which is how you double a value without a second register.',
        views: [
          { kind: 'code', label: 'program.asm', active: 1, numbers: [0, 1, 2, 3], lines: ['LOAD R1, 5', 'ADD  R1, R1', 'STORE [100], R1', 'HALT'] },
          { kind: 'cells', rows: [
            { label: 'registers', cells: [{ label: 'PC', value: '2' }, { label: 'R1', value: '10', state: 'on' }, { label: 'R2', value: '0' }, { label: 'R3', value: '0' }] },
            { label: 'memory', cells: [{ label: 'mem[100]', value: '0' }, { label: '…', value: '—' }] },
          ] },
        ],
      },
      {
        title: 'Trace: STORE [100], R1',
        short: 'STORE [100]',
        body: 'PC = 2 runs `STORE [100], R1`: the address 100 goes on the bus and the 10 in R1 is written into memory cell 100. For the first time the program has left a mark outside the CPU. Stores are the slow instructions in real programs, because memory is roughly a hundred cycles away when the cache misses.',
        takeaway: 'Registers vanish when the program ends; memory persists. Moving data from registers to memory is how a running program has any effect that outlives it.',
        views: [
          { kind: 'code', label: 'program.asm', active: 2, numbers: [0, 1, 2, 3], lines: ['LOAD R1, 5', 'ADD  R1, R1', 'STORE [100], R1', 'HALT'] },
          { kind: 'cells', rows: [
            { label: 'registers', cells: [{ label: 'PC', value: '3' }, { label: 'R1', value: '10' }, { label: 'R2', value: '0' }, { label: 'R3', value: '0' }] },
            { label: 'memory', cells: [{ label: 'mem[100]', value: '10', state: 'on' }, { label: '…', value: '—' }] },
          ] },
        ],
      },
      {
        title: 'Trace: HALT',
        short: 'HALT',
        body: 'PC = 3 executes `HALT`: instructions stop. The machine rests with R1 = 10, `mem[100] = 10`, and the PC still pointing at slot 3. That is the whole semantics of a program: a starting memory state, a sequence of small edits, and a final state. Given the same inputs, the same edits happen again.',
        takeaway: 'A program is a recipe for changing memory. That determinism is what makes programs testable — and what makes a single wrong instruction produce a reliably wrong answer.',
        remember: 'In the playground, `MOV R1, 5` loads the constant and `LOAD` reads from memory.',
        views: [
          { kind: 'code', label: 'program.asm', active: 3, numbers: [0, 1, 2, 3], lines: ['LOAD R1, 5', 'ADD  R1, R1', 'STORE [100], R1', 'HALT'] },
          { kind: 'cells', rows: [
            { label: 'final state', cells: [{ label: 'PC', value: '3' }, { label: 'R1', value: '10', state: 'on' }, { label: 'mem[100]', value: '10', state: 'on' }, { label: 'flag Z', value: '0' }] },
          ] },
        ],
      },
      {
        title: 'Compilers and interpreters',
        short: 'Compile vs interpret',
        body: 'A compiler translates a whole program ahead of time: C becomes assembly, an assembler encodes each line into 1 to 15 bytes of machine code, and a linker joins your code with libraries into one executable. An interpreter does not translate ahead; it walks a prepared form of the program — tokens, an AST, or bytecode — and performs each instruction itself, one at a time.',
        takeaway: 'Compiled code is ready before it runs and goes straight to silicon; interpreted code skips the build and stays portable, but every operation passes through the interpreter.',
        views: [
          { kind: 'code', label: 'Two routes from the same idea', wrap: true, lines: [
            'C:      int x = a + b;',
            '  asm:      add eax, edx          ; one line, one machine instruction',
            '  machine:  01 D8                 ; two bytes the CPU executes directly',
            '',
            'Python: x = a + b',
            '  bytecode: LOAD_FAST a · LOAD_FAST b · BINARY_OP + · STORE_FAST x',
            '  CPython’s loop performs each of those four instructions in C.',
          ] },
          { kind: 'annotation', items: [
            { label: 'Compiled', text: 'Build once, then the CPU executes the bytes directly. Fast to run; tied to one architecture.', tone: 'accent' },
            { label: 'Interpreted', text: 'The interpreter performs each instruction. Starts instantly and runs anywhere; slower per operation.', tone: 'warn' },
            { label: 'JIT', text: 'Start interpreted, compile hot functions while running, fall back if assumptions break.', tone: 'good' },
          ] },
        ],
      },
    ],
    takeaways: [
      'An instruction is a number — opcode plus operands — and assembly is just a readable spelling of that number.',
      'A running program is a sequence of small, named changes to registers and memory; the PC decides which change happens next.',
      'Compilers translate everything ahead of time into machine code; interpreters perform a portable instruction stream; JITs sit in between by compiling only what runs hot.',
    ],
    quiz: {
      q: 'After the trace above finishes, what are R1, `mem[100]` and the PC? If `STORE [100], R1` were deleted, what would change?',
      a: 'R1 = 10, mem[100] = 10, PC = 3 (pointing at HALT). Without the store, R1 would still be 10 but mem[100] would stay 0, and the PC would have advanced past the changed program. The register result is invisible to anything outside the CPU until it is stored.',
    },
  },

  {
    id: 'cpu-caches',
    title: 'Why Locality Rules',
    subtitle: 'Registers are instant, RAM is far away, and caches are how the CPU hides the trip.',
    minutes: 7,
    level: 'Core',
    diagramLabel: 'Cache and locality diagrams',
    learn: [
      'Why caches exist between the core and RAM',
      'What a 64-byte cache line is and why it is never one byte',
      'How temporal and spatial locality make row-major loops roughly 10× faster',
    ],
    steps: [
      {
        title: 'The gap',
        short: 'The gap',
        body: 'A register answers in a fraction of a nanosecond. Main memory is about 100 ns away — hundreds of times slower. If the CPU waited for RAM on every instruction, most cycles would pass with the core doing nothing. So small, fast memories called **caches** sit between the two and hold copies of the data and instructions most likely to be needed next.',
        takeaway: 'Caches hide latency by predicting what will be reused. When the prediction is right, memory looks almost as fast as a register; when it is wrong, you pay full price plus the bookkeeping.',
        remember: 'Register: ~0.3 ns. RAM: ~100 ns.',
        views: [
          { kind: 'ladder', highlight: ['RAM'], rows: [
            { name: 'Register', value: 0.3, display: '~0.3 ns', detail: 'inside the core' },
            { name: 'L1 cache', value: 1, display: '~1 ns', detail: 'tens of KB per core' },
            { name: 'L2 cache', value: 4, display: '~4 ns', detail: '~1 MB per core' },
            { name: 'L3 cache', value: 15, display: '~10–30 ns', detail: 'tens of MB, shared' },
            { name: 'RAM', value: 100, display: '~100 ns', detail: '8–32 GB off to the side' },
          ] },
        ],
      },
      {
        title: 'Smaller, faster, closer',
        short: 'L1 · L2 · L3',
        body: 'L1 is tiny — tens of KB — and sits right beside each core. L2 is larger, around a megabyte per core. L3 is larger again, tens of megabytes, shared by all cores. Each step down the ladder is bigger and a few times slower. The hardware keeps promoting recently used lines upward; a hit in L1 costs about a nanosecond, a miss starts the trip downward.',
        takeaway: 'The hierarchy is a chain of bets on reuse. Each level is cheaper per byte and slower per access; the smallest, fastest level has to be kept small to stay fast.',
        remember: 'Smaller = faster = closer to the core.',
        views: [
          { kind: 'ladder', highlight: ['L1 cache'], rows: [
            { name: 'L1 cache', value: 1, display: '~1 ns', detail: '32–64 KB per core · instructions + data' },
            { name: 'L2 cache', value: 4, display: '~4 ns', detail: '~1 MB per core' },
            { name: 'L3 cache', value: 15, display: '~10–30 ns', detail: '16–64 MB shared by all cores' },
            { name: 'RAM', value: 100, display: '~100 ns', detail: '8–32 GB' },
            { name: 'SSD', value: 100000, display: '~100 µs', detail: '256 GB – 2 TB' },
          ] },
        ],
      },
      {
        title: 'One cache line, 64 bytes',
        short: '64-byte lines',
        body: 'A cache never moves a single byte. It moves a whole **line**, typically 64 bytes aligned on a 64-byte boundary. When your code reads `array[0]`, the CPU fetches `array[0]` through `array[15]` (for 4-byte integers) in one go. That is a bet that you will want the neighbours soon — and most of the time, in real programs, you do.',
        takeaway: 'Line granularity makes sequential access cheap and scattered access expensive. The cache pays for 64 bytes whether you asked for 4 or not.',
        remember: '64 bytes = 16 ints = 8 doubles = 64 chars.',
        views: [
          { kind: 'cells', rows: [
            { label: 'memory around address 100', cells: [
              { label: 'mem[100]', value: 'A3', state: 'on' }, { label: 'mem[101]', value: '07' }, { label: 'mem[102]', value: 'FF' }, { label: 'mem[103]', value: '12' },
              { label: 'mem[104]', value: '9C' }, { label: 'mem[105]', value: '4D' }, { label: 'mem[106]', value: '00' }, { label: 'mem[107]', value: '5E' },
            ] },
            { label: 'what one miss actually fetches', cells: [
              { label: 'cache line', value: 'bytes 100 – 163 · 64 bytes', state: 'on' },
              { label: 'you asked for', value: '4 bytes' },
              { label: 'you got', value: '16 ints, 1 for now' },
            ] },
          ] },
        ],
      },
      {
        title: 'Temporal and spatial locality',
        short: 'Locality',
        body: 'Two habits pay off. **Temporal locality**: something used once is likely to be used again soon — a loop counter, a hot variable — so keep it cached. **Spatial locality**: something near an address you touched is likely to be touched soon — the next array element — so fetch whole lines. Real programs strongly obey both, which is the only reason caches that are 1/1000th the size of memory work so well.',
        takeaway: 'Caches reward programs that reuse data and walk memory in order. The hardware is doing statistics on your past accesses; give it a predictable pattern.',
        remember: 'Use it again (temporal) or use its neighbour (spatial).',
        views: [
          { kind: 'annotation', items: [
            { label: 'Temporal locality', text: '“I used this once, I will use it again.” Keep hot variables and loop counters in registers and L1; call the same function repeatedly rather than once.', tone: 'accent' },
            { label: 'Spatial locality', text: '“I used this, I will use its neighbour.” Arrays beat linked lists here; the next element is already in the line you just paid for.', tone: 'good' },
            { label: 'The bet', text: 'If a program jumps around random addresses, every access is a miss and the cache only adds overhead. Slow code is often really unpredictable memory access.', tone: 'warn' },
          ] },
        ],
      },
      {
        title: 'The same loop, two orders',
        short: 'Row order',
        body: 'Take one 1024 × 1024 matrix of 4-byte integers — 4 MB — and sum it twice. Walking row by row, each 64-byte line delivers 16 numbers before the next line is needed, so 15 of every 16 reads hit, and the prefetcher sees the steady pattern coming. This order touches memory as 65,536 lines, once each.',
        takeaway: 'Row-major access uses every byte of every line it pays for. The arithmetic is identical to the column version; only the address order differs.',
        views: [
          { kind: 'code', label: 'Row by row — memory addresses increase step by step', wrap: true, lines: [
            'for (let row = 0; row < 1024; row++)',
            '  for (let col = 0; col < 1024; col++)',
            '    sum += m[row][col];   // addresses: 0, 4, 8, 12, 16, 20 …',
          ] },
          { kind: 'costchips', items: [
            { label: '4-byte ints per line', value: '16' },
            { label: 'line reuse', value: '15 of 16 reads hit', tone: 'good' },
            { label: 'cache lines fetched', value: '≈ 65,536' },
            { label: 'time (illustrative)', value: '≈ 0.4 s', tone: 'good' },
          ] },
        ],
      },
      {
        title: 'Column order, and the 10× gap',
        short: 'Column order',
        body: 'Column by column, consecutive reads are 4 KB apart — one whole row. Each read pulls a 64-byte line and uses only 4 bytes of it, then that line is usually evicted long before the next column returns to it. The cache fetches roughly 16 times as many lines for the same additions. Same arithmetic, same result: about 10× slower.',
        takeaway: 'Locality-aware loops can be roughly 10× faster without changing the algorithm. The cost is only the care it takes to walk memory in the order it is laid out.',
        remember: 'Walk memory the way it is laid out: row by row in C, Java, JavaScript and Python.',
        views: [
          { kind: 'code', label: 'Column by column — the same matrix, loops swapped', wrap: true, lines: [
            'for (let col = 0; col < 1024; col++)',
            '  for (let row = 0; row < 1024; row++)',
            '    sum += m[row][col];   // addresses: 0, 4096, 8192, 12288 …',
          ] },
          { kind: 'costchips', items: [
            { label: 'stride per step', value: '4 KB' },
            { label: 'useful bytes per line', value: '4 of 64', tone: 'warn' },
            { label: 'cache lines fetched', value: '≈ 1,000,000' },
            { label: 'time (illustrative)', value: '≈ 4 s', tone: 'bad' },
          ] },
        ],
      },
    ],
    takeaways: [
      'Caches exist because RAM is roughly 100 times slower than a register; they hold recently used data close to the core and only pay off when it is reused.',
      'The unit of transfer is a 64-byte cache line, not a byte: sequential access uses every byte of a line, scattered access wastes most of it.',
      'Temporal and spatial locality are the two habits caches reward; swapping two loop lines to walk a matrix in memory order can be about 10× faster for free.',
    ],
    quiz: {
      q: 'Both loops sum the same 1024 × 1024 `int` matrix and do the same number of additions. Why is the column-by-column version roughly 10× slower?',
      a: 'Its inner loop steps by 4 KB, so consecutive reads land in different 64-byte lines. Each line fetched is used for only one 4-byte integer before being evicted, so the cache fetches about 16 times as many lines (≈ 1,000,000 instead of 65,536) and most of each line is wasted. The row-major version uses 16 ints per line and lets the hardware prefetcher work.',
    },
  },

  // =========================================================================
  // MODULE 03 — MEMORY
  // =========================================================================
  {
    id: 'memory-hierarchy',
    title: 'The Latency Ladder',
    subtitle: 'From a register to a spinning disk, each level is bigger, cheaper and slower.',
    minutes: 6,
    level: 'Core',
    diagramLabel: 'Latency ladder chart',
    learn: [
      'Typical latencies from registers to disks, on one log scale',
      'Why each step down is bigger and cheaper per byte',
      'A human-scale analogy for how far apart the levels really are',
    ],
    steps: [
      {
        title: 'Registers and caches',
        short: 'Registers & caches',
        body: 'Latency is how long one read takes when it finally happens. A register read is about 0.3 ns — less than a clock cycle. L1 cache is around 1 ns, L2 a few nanoseconds, and L3 roughly 10 to 30 ns. These levels are small and expensive per byte because they are built from the fastest memory technology, placed right next to the core.',
        takeaway: 'The fastest levels are tiny and costly per byte. Spending that silicon is worth it because the same few values are read over and over.',
        views: [
          { kind: 'ladder', rows: [
            { name: 'Register', value: 0.3, display: '~0.3 ns', detail: 'inside the core' },
            { name: 'L1 cache', value: 1, display: '~1 ns', detail: 'tens of KB per core' },
            { name: 'L2 cache', value: 4, display: '~4 ns', detail: '~1 MB per core' },
            { name: 'L3 cache', value: 15, display: '~10–30 ns', detail: 'tens of MB, shared' },
          ] },
        ],
      },
      {
        title: 'RAM',
        short: 'RAM',
        body: 'Main memory holds the running program and its data: typically 8–32 GB on a laptop, at around 100 ns per access. That is instant to a person and roughly a hundred cache hits to a CPU. Every byte is individually addressable, and any byte not currently in a cache costs the full trip across the memory bus and back.',
        takeaway: 'RAM is the warehouse: large, cheap enough to hold everything running, and far enough away that every uncached access is a visible pause.',
        views: [
          { kind: 'ladder', highlight: ['RAM'], rows: [
            { name: 'Register', value: 0.3, display: '~0.3 ns', detail: 'inside the core' },
            { name: 'L1 cache', value: 1, display: '~1 ns', detail: 'tens of KB per core' },
            { name: 'L3 cache', value: 15, display: '~10–30 ns', detail: 'tens of MB, shared' },
            { name: 'RAM', value: 100, display: '~100 ns', detail: '8–32 GB · every byte addressable' },
          ] },
        ],
      },
      {
        title: 'SSD and HDD',
        short: 'SSD & HDD',
        body: 'An SSD answers in roughly 100 µs — about a thousand RAM accesses — because it is still flash memory with its own controller, pages and blocks. A hard disk takes about 10 ms to move its arm and wait for the right sector, a hundred times slower again. A network round trip inside a data centre is under a millisecond; across an ocean, 100 ms or more.',
        takeaway: 'Leaving the machine costs orders of magnitude more than staying in RAM. Storage is for persistence and size, never for speed you can rely on.',
        views: [
          { kind: 'ladder', highlight: ['SSD', 'HDD'], rows: [
            { name: 'RAM', value: 100, display: '~100 ns', detail: 'memory bus' },
            { name: 'SSD', value: 100000, display: '~100 µs', detail: 'flash · no moving parts' },
            { name: 'HDD', value: 10000000, display: '~10 ms', detail: 'arm + spinning platter' },
            { name: 'Network (same DC)', value: 500000, display: '~0.5 ms', detail: 'one round trip' },
          ] },
        ],
      },
      {
        title: 'The ladder in one picture',
        short: 'One picture',
        body: 'Put every level on one log-scale chart and the shape is obvious: each rung is roughly 10× to 1,000× slower than the one above, and orders of magnitude larger and cheaper per byte. The ratios matter more than the absolute numbers. Machines get faster, but RAM will still be about a hundred cache hits away, and a disk millions.',
        takeaway: 'Each rung buys capacity with latency. The hierarchy only works because programs reuse what they touch, so most accesses stop near the top.',
        remember: 'Fast is small and expensive; big is slow and cheap.',
        views: [
          { kind: 'ladder', highlight: ['RAM'], rows: [
            { name: 'Register', value: 0.3, display: '~0.3 ns', detail: '1 KB or less' },
            { name: 'L1 cache', value: 1, display: '~1 ns', detail: '32–64 KB' },
            { name: 'L3 cache', value: 15, display: '~10–30 ns', detail: '16–64 MB' },
            { name: 'RAM', value: 100, display: '~100 ns', detail: '8–32 GB' },
            { name: 'SSD', value: 100000, display: '~100 µs', detail: '256 GB – 2 TB' },
            { name: 'HDD', value: 10000000, display: '~10 ms', detail: '1–8 TB' },
            { name: 'Network', value: 50000000, display: '~50 ms', detail: 'cross-continent round trip' },
          ] },
        ],
      },
      {
        title: 'Human scale',
        short: 'Human scale',
        body: 'Stretch the ladder so an L1 hit takes one second. Then a register read is a third of a second, an L2 hit is four seconds, and a RAM access is one minute forty. An SSD read becomes almost a day, a hard-disk read about four months, and a transatlantic round trip about a year and a half. The ratios are the lesson; the exact numbers move with hardware.',
        takeaway: 'Human-scale time makes the hierarchy intuitive: you would never fetch a letter by waiting four months. Design software so the common case stays in the top seconds.',
        remember: 'If L1 were 1 second: RAM ≈ 1.5 minutes, SSD ≈ a day, HDD ≈ 4 months.',
        views: [
          { kind: 'ladder', rows: [
            { name: 'Register', value: 0.3, display: '~0.3 ns', human: '0.3 seconds' },
            { name: 'L1 cache', value: 1, display: '~1 ns', human: '1 second' },
            { name: 'L2 cache', value: 4, display: '~4 ns', human: '4 seconds' },
            { name: 'L3 cache', value: 15, display: '~15 ns', human: '15 seconds' },
            { name: 'RAM', value: 100, display: '~100 ns', human: '1 min 40 s' },
            { name: 'SSD', value: 100000, display: '~100 µs', human: 'almost a day' },
            { name: 'HDD', value: 10000000, display: '~10 ms', human: 'about 4 months' },
            { name: 'Network', value: 50000000, display: '~50 ms', human: 'about 1.6 years' },
          ], axis: 'Log scale, values for a typical laptop. Scaled so an L1 hit takes 1 second.' },
        ],
      },
      {
        title: 'Bigger and cheaper per byte',
        short: 'Bigger, cheaper',
        body: 'Roughly, a megabyte of L3 cache costs far more to build than a megabyte of RAM, RAM costs more than flash, and flash costs more than a spinning platter. Consumer prices in 2025 were around a few dollars per GB of RAM, under ten cents per GB of SSD and a couple of cents per GB of hard disk. The ordering does not change.',
        takeaway: 'You can have any two of fast, large and cheap. The memory hierarchy is how a computer gets all three: small amounts of each, arranged so hot data stays fast.',
        views: [
          { kind: 'costchips', items: [
            { label: 'Registers', value: '~1 KB · fastest · most expensive per byte' },
            { label: 'L3 cache', value: '~32 MB' },
            { label: 'RAM', value: '~16 GB · a few $ per GB' },
            { label: 'SSD', value: '~1 TB · ~$0.08 per GB' },
            { label: 'HDD', value: '~8 TB · ~$0.02 per GB' },
            { label: 'Tape (for scale)', value: 'cheapest per GB, minutes to reach' },
          ] },
        ],
      },
    ],
    takeaways: [
      'Each level of the memory hierarchy is roughly 10× to 1,000× slower than the one above: register, L1–L3, RAM, SSD, HDD, network.',
      'The slower the level, the larger and cheaper per byte it is; coordinates in the ladder are illustrative, but the gaps are real and persistent.',
      'On human scale, if an L1 hit were one second, RAM would be minutes, an SSD a day and a hard disk months — so design to keep hot data near the top.',
    ],
    quiz: {
      q: 'Using the human-scale analogy (L1 hit = 1 second), roughly how long is a RAM access, an SSD read and a hard-disk read?',
      a: 'RAM is about 100 ns × 10^9, i.e. ~100 seconds — about one and a half minutes. An SSD read is ~100 µs, i.e. ~100,000 seconds — a little over a day. A hard-disk read is ~10 ms, i.e. ~10^7 seconds — around four months.',
    },
  },

  {
    id: 'ram-and-addresses',
    title: 'Memory Is a Numbered Array',
    subtitle: 'One giant array of bytes with a number for each — that is the whole model.',
    minutes: 6,
    level: 'Core',
    diagramLabel: 'Memory and address diagrams',
    learn: [
      'How bytes, addresses and multi-byte values fit together',
      'What actually happens on a load, from cache check to value returned',
      'Why “go to address N” is the fundamental verb — and where buffer overflows come from',
    ],
    steps: [
      {
        title: 'A numbered array of bytes',
        short: 'Numbered bytes',
        body: 'Think of memory as one flat array: byte at address 0, byte at address 1, and so on. On a 64-bit machine addresses are 64 bits wide, though only a tiny fraction are backed by real chips at any moment. A 4-byte integer at address `0x1000` lives in the four bytes at `0x1000`, `0x1001`, `0x1002` and `0x1003`.',
        takeaway: 'Addresses are just integers, and multi-byte values are spans of neighbouring bytes. That regularity is what lets one load instruction handle every type.',
        views: [
          { kind: 'cells', rows: [{ label: 'A 4-byte integer at 0x1000 (little-endian: low byte first)', cells: [
            { label: '0x1000', value: '2A', state: 'on' }, { label: '0x1001', value: '00' }, { label: '0x1002', value: '00' }, { label: '0x1003', value: '00' },
            { label: '0x1004', value: '7F' }, { label: '0x1005', value: 'FF' }, { label: '0x1006', value: '00' }, { label: '0x1007', value: '00' },
          ] }] },
          { kind: 'costchips', items: [
            { label: '64-bit address', value: '2^64 bytes = 16 EiB' },
            { label: 'mapped at once', value: 'a few GB per process' },
            { label: '0x102A at 0x1000', value: 'little-endian byte order' },
          ] },
        ],
      },
      {
        title: 'What a load does',
        short: 'A load',
        body: 'A load starts with an address, not a value. The core first checks its caches: a hit returns in a few nanoseconds. On a miss, the address goes over the memory bus, the memory controller reads a whole 64-byte line from DRAM, the line is stored in the cache, and the bytes you asked for are sliced out and delivered to a register. Every step is hardware, invisible to your code.',
        takeaway: 'A load is address → cache check → line fill → value. The cache check is the fast path; the full round trip is the price of a miss.',
        remember: 'Address in → line fetched → value out.',
        views: [
          { kind: 'cpu', phase: 'execute', phaseNote: 'LOAD: address 0x1000 → cache miss → 64-byte line from DRAM → bytes → R1', active: ['regs', 'bus', 'mem'], pc: 2, ir: 'LOAD R1, [0x1000]', regs: [0, 42, 0, 0], z: false, busText: 'address 0x1000 → · line 0x1000–0x103F ←', mem: 'DRAM → cache line → R1', memSub: 'off-chip on a miss', note: 'The cache is checked first; only a miss travels the bus.' },
          { kind: 'flow', active: 2, steps: [
            { n: 1, label: 'Address in a register or instruction', detail: '0x1000' },
            { n: 2, label: 'Cache check', detail: 'Tag compare. Hit → return the value in ~1 ns.' },
            { n: 3, label: 'Miss: request the 64-byte line from DRAM', detail: '~100 ns round trip over the memory bus.' },
            { n: 4, label: 'Install the line in cache', detail: 'The whole line is kept; neighbours come along for free.' },
            { n: 5, label: 'Return the requested bytes', detail: 'The load writes them into the destination register.' },
          ] },
        ],
      },
      {
        title: 'Pointers are addresses',
        short: 'Pointers',
        body: 'A pointer is a variable whose value is an address. `&x` takes x’s address; `*p` reads or writes the bytes at whatever address p holds. The CPU has no idea that p is a pointer — to the hardware, `*p` is simply a load whose address comes from a register. Types exist in the compiler, not in the memory.',
        takeaway: 'Pointers are just numbers that happen to be used as addresses. That is what makes them powerful — and what makes a wrong address silently touch the wrong data.',
        views: [
          { kind: 'code', label: 'C', lines: [
            'int x = 42;        // x lives at address 0x1000',
            'int *p = &x;       // p holds 0x1000',
            'int y = *p;        // load from address in p → 42',
            '*p = 7;            // store 7 to address 0x1000 → x is now 7',
          ] },
          { kind: 'cells', rows: [{ label: 'After int *p = &x', cells: [
            { label: 'p', value: '0x1000', state: 'on' },
            { label: 'mem[0x1000]', value: '2A' },
            { label: 'mem[0x1001]', value: '00' },
            { label: '*p', value: '42' },
          ] }] },
        ],
      },
      {
        title: 'The 64-bit address space',
        short: '64-bit space',
        body: 'With 64-bit addresses a process could name 2^64 bytes — 16 exbibytes, more storage than exists on Earth. Real chips decode only 48 or 57 of those bits, and the operating system maps just the regions a process actually uses: code, heap, stacks, shared libraries. The rest of the address space is holes, and touching a hole is a fault.',
        takeaway: 'The address space is mostly empty on purpose: gaps catch wild pointers, and only what is used costs physical memory or page-table entries.',
        views: [
          { kind: 'costchips', items: [
            { label: 'address width', value: '64 bits' },
            { label: 'addressable', value: '2^64 B = 16 EiB' },
            { label: 'decoded by today’s chips', value: '48–57 bits' },
            { label: 'mapped per process', value: 'a few GB', tone: 'accent' },
          ] },
          { kind: 'tree', nodes: [
            { depth: 0, kind: 'dir', label: 'One process’s address space', meta: 'what the page table maps' },
            { depth: 1, kind: 'block', label: '0x00000000 – 0x00400000', meta: 'unmapped hole' },
            { depth: 1, kind: 'block', label: '0x00400000 – 0x00480000', meta: 'code · read + execute', state: 'on' },
            { depth: 1, kind: 'block', label: '0x00600000 – 0x00620000', meta: 'heap · read + write' },
            { depth: 1, kind: 'block', label: '0x7FFC00000000 …', meta: 'stack · read + write' },
            { depth: 1, kind: 'block', label: '0x7F0000000000 …', meta: 'shared libraries · read + execute' },
          ] },
        ],
      },
      {
        title: 'Go to address N',
        short: 'Address N',
        body: 'Here is the fundamental verb of memory: **go to address N and read or write what is there**. The load instruction itself does no type check, no bounds check and no permission check — checking is the job of the code that computed N, and of page tables in hardware. When a bug builds N from arriving input without validating it, the program can be talked into going somewhere it should not.',
        takeaway: 'Memory does exactly what the address says. Every memory-safety feature above it — bounds checks, managed runtimes, page permissions — exists to constrain how N is computed.',
        remember: 'Memory has no idea what you meant. Only where you pointed.',
        views: [
          { kind: 'cells', rows: [{ label: 'One load, one address', cells: [
            { label: 'address (from code or input)', value: 'N', state: 'on' },
            { label: '→', value: 'mem[N]' },
            { label: 'type check?', value: 'none' },
            { label: 'bounds check?', value: 'none' },
            { label: 'permission check?', value: 'page table only' },
          ] }] },
        ],
      },
      {
        title: 'Bounds, pages and overflows',
        short: 'Overflows',
        body: 'The operating system keeps a page table per process saying which address ranges are backed by RAM and with what permissions. Reading a hole triggers a page fault and the process dies — a clean crash, not silent nonsense. Buffer overflows are dangerous because they write into the next **mapped** range, which is legal to the CPU and fatal to the program’s logic: a length field, a return address, a neighbouring variable.',
        takeaway: 'Bounds checks cost a comparison and a branch; skipping them buys a little speed and hands the next variable’s security to whoever controls the input.',
        views: [
          { kind: 'cells', rows: [{ label: 'An array of 8 bytes followed by other data', cells: [
            { label: 'buf[0]', value: '61' }, { label: 'buf[1]', value: '62' }, { label: 'buf[2]', value: '63' }, { label: 'buf[3]', value: '64' },
            { label: 'buf[4]', value: '65' }, { label: 'buf[5]', value: '66' }, { label: 'buf[6]', value: '67' }, { label: 'buf[7]', value: '68' },
            { label: 'next: length', value: '8', state: 'on' }, { label: 'next: return addr', value: '0x4012A0', state: 'warn' },
          ], note: 'Writing a 12-byte string into buf overwrites the length field and half the return address — inside the same mapped page, so nothing stops it.' }] },
          { kind: 'annotation', items: [
            { label: 'Unmapped hole', text: 'Touching it → page fault → process killed. Loud and safe.', tone: 'good' },
            { label: 'Mapped neighbour', text: 'Writing past an array into the next variable → no fault. Quiet and dangerous.', tone: 'bad' },
            { label: 'The fix', text: 'Check the length before writing, or use a runtime that checks it for you.', tone: 'accent' },
          ] },
        ],
      },
    ],
    takeaways: [
      'Memory is one flat array of bytes; an address is an index, and multi-byte values are spans of neighbouring addresses.',
      'A load is a cache check followed, on a miss, by fetching a whole line from DRAM; pointers are simply values used as addresses.',
      'The CPU trusts the address it is given, so safety comes from how the address is computed: bounds checks and page permissions stand between a bug and a breach.',
    ],
    quiz: {
      q: 'A 10-byte string is copied into `char buf[8]` on the stack. Why might the program keep running for a while before anything goes visibly wrong?',
      a: 'The bytes past `buf[7]` land in the same mapped stack page, which is writable, so the CPU sees nothing illegal. The overflow quietly corrupts whatever sits next — a saved value, a length, or the return address — and the failure only shows up later, often far from the copy. Unmapped holes would fault immediately; mapped neighbours do not.',
    },
  },

  // =========================================================================
  // MODULE 04 — STORAGE
  // =========================================================================
  {
    id: 'disks-and-ssds',
    title: 'Storage Never Sees One Byte',
    subtitle: 'Hard disks move sectors, flash moves pages, and both erase in blocks.',
    minutes: 7,
    level: 'Working knowledge',
    diagramLabel: 'Disk platter and flash block diagrams',
    learn: [
      'How a hard disk is laid out, and where its milliseconds go',
      'How NAND flash organises pages and blocks, and why overwriting in place is impossible',
      'What write amplification and wear levelling are, and why storage granularity shapes everything above it',
    ],
    steps: [
      {
        title: 'A hard disk is a spinning platter',
        short: 'Platters & tracks',
        body: 'A hard disk stacks magnetic platters that spin at 5,400 to 7,200 RPM. Each surface is divided into concentric **tracks**, and each track into **sectors** — 512 bytes historically, 4 KB in modern 4Kn drives. A read/write head on a single arm flies over one track at a time, and the platter completes one turn roughly every 8 ms.',
        takeaway: 'One head, many tracks: the geometry forces the disk to serve one location at a time. Sequential data is cheap; hopping between tracks is not.',
        views: [
          { kind: 'disk', tracks: 4, sectors: 12, hot: [{ track: 1, sector: 2, state: 'read' }], legend: ['tracks = concentric rings', 'sectors = arcs on a track', 'highlighted = one read target'], note: 'A 4-track platter drawn flat. The arm reaches one track at a time.' },
        ],
      },
      {
        title: 'Seek plus rotation equals milliseconds',
        short: 'Seek + rotate',
        body: 'To read one sector the arm first **seeks** to the right track — typically 4 to 10 ms — then waits for the sector to rotate under the head, about 2 to 4 ms on average. The transfer itself takes microseconds. That is why random 4 KB reads top out around 100 to 200 per second on a hard disk, while a sequential stream reaches hundreds of MB per second.',
        takeaway: 'On a hard disk, where you read costs far more than how much. Batching, sorting and sequential layout are the only ways to get real bandwidth.',
        remember: 'Seek (~4–10 ms) + rotation (~2–4 ms) + transfer (µs) = one random read.',
        views: [
          { kind: 'disk', tracks: 4, sectors: 12, hot: [{ track: 3, sector: 5, state: 'write' }], legend: ['highlighted = target sector', 'the cost is mostly moving the arm there'], note: 'One random read: the arm moves to track 3, then waits for sector 5 to come around.' },
          { kind: 'costchips', items: [
            { label: 'seek', value: '~4–10 ms' },
            { label: 'rotation wait', value: '~2–4 ms avg' },
            { label: 'transfer 4 KB', value: '~0.02 ms' },
            { label: 'random 4 KB reads', value: '~100–200 per second', tone: 'warn' },
            { label: 'sequential stream', value: '~150–250 MB/s', tone: 'good' },
          ] },
        ],
      },
      {
        title: 'Flash is pages inside blocks',
        short: 'Pages in blocks',
        body: 'An SSD has no moving parts, but it still has geometry. NAND flash is organised as **blocks** containing **pages**: typically a page is 4 to 16 KB and a block holds hundreds of pages, a few megabytes in total. Reads and writes work one page at a time. An erase wipes a whole block at once and sets every bit in it back to 1.',
        takeaway: 'Reads and writes are page-sized; erases are block-sized. That mismatch between write unit and erase unit is the source of every SSD quirk that follows.',
        remember: 'Reads and writes: pages. Erases: whole blocks.',
        views: [
          { kind: 'disk', variant: 'nand', legend: ['each row is a block', 'each box is one page'], blocks: [
            { label: 'Block 41', sub: '256 pages × 16 KB = 4 MB', pages: [
              { label: 'page 0', state: 'valid', text: 'holds data' },
              { label: 'page 1', state: 'valid', text: 'holds data' },
              { label: 'page 2', state: 'valid', text: 'holds data' },
              { label: 'page 3', state: 'free', text: 'erased · empty' },
              { label: 'page 4', state: 'free', text: 'erased · empty' },
              { label: '…', state: 'free', text: '251 more' },
            ] },
            { label: 'Block 42', sub: '256 pages × 16 KB = 4 MB', pages: [
              { label: 'page 0', state: 'valid', text: 'holds data' },
              { label: 'page 1', state: 'stale', text: 'old version' },
              { label: 'page 2', state: 'free', text: 'erased · empty' },
              { label: 'page 3', state: 'bad', text: 'retired · worn out' },
              { label: '…', state: 'free', text: '252 more' },
            ] },
          ], note: 'Reads and writes happen a page at a time. An erase clears an entire block.' },
        ],
      },
      {
        title: 'Overwriting in place is not a thing',
        short: 'No overwrite',
        body: 'Rewriting one page in place would mean erasing its entire block, which would destroy the 255 other pages beside it. So the controller writes the new version into a fresh page and marks the old one stale. Later, when a block fills up with stale pages, it copies the few still-valid pages out, erases the whole block, and marks it free.',
        takeaway: 'Flash never updates in place; it appends and later reclaims. That keeps writes fast and atomic at page level, at the cost of background copying and garbage collection.',
        remember: 'Write the new page elsewhere, mark the old one stale, erase the block later.',
        views: [
          { kind: 'disk', variant: 'nand', legend: ['same page, new version written elsewhere'], blocks: [
            { label: 'Block 41', sub: 'before: page 1 held “A”', pages: [
              { label: 'page 0', state: 'valid', text: 'holds data' },
              { label: 'page 1', state: 'stale', text: 'old “A” · stale' },
              { label: 'page 2', state: 'valid', text: 'new “B” · written here' },
              { label: 'page 3', state: 'free', text: 'erased · empty' },
              { label: '…', state: 'free', text: '252 more' },
            ] },
            { label: 'Reclaiming Block 41', sub: 'when stale pages pile up', pages: [
              { label: 'step 1', state: 'valid', text: 'copy live pages out' },
              { label: 'step 2', state: 'erased', text: 'ERASE whole block → all 1s' },
              { label: 'step 3', state: 'free', text: 'block is free again' },
            ] },
          ], note: 'The old copy is invalidated, not overwritten. The erase happens later, to the whole block at once.' },
        ],
      },
      {
        title: 'Write amplification and wear',
        short: 'Amplification',
        body: 'Copying live pages, erasing and rewriting means the flash does more work than the file system asked for; the ratio is called **write amplification**, typically 1.5× to 3× for mixed workloads. Flash cells also wear out after roughly 1,000 to 3,000 erase cycles for TLC NAND. So the controller spreads writes across the whole drive — **wear levelling** — and keeps spare blocks to replace failures.',
        takeaway: 'An SSD is a tiny computer hiding its physics: it trades extra background writes and over-provisioned space for steady speed and a long life.',
        remember: 'Every SSD has a controller running a flash translation layer — you never address flash pages directly.',
        views: [
          { kind: 'costchips', items: [
            { label: 'you write', value: '4 KB' },
            { label: 'controller may do', value: 'write + copy live pages + erase + rewrite', tone: 'warn' },
            { label: 'write amplification', value: '1.5× – 3× typical' },
            { label: 'erase endurance (TLC)', value: '~1,000 – 3,000 cycles' },
            { label: 'wear levelling', value: 'writes spread over every block' },
          ] },
          { kind: 'disk', variant: 'nand', legend: ['the controller keeps some blocks in reserve'], blocks: [
            { label: 'Physical blocks', pages: [
              { label: 'blk 17', state: 'valid', text: 'hot file' },
              { label: 'blk 18', state: 'valid', text: 'cold file' },
              { label: 'blk 19', state: 'erased', text: 'just erased' },
              { label: 'blk 20', state: 'write', text: 'receiving wear-levelled writes' },
              { label: 'blk 21', state: 'free', text: 'spare · over-provisioned' },
              { label: 'blk 22', state: 'bad', text: 'retired after too many erases' },
            ] },
          ] },
        ],
      },
      {
        title: 'Storage is quantised',
        short: 'Quantised',
        body: 'Because the device works in pages and blocks, every layer above inherits the granularity: file systems allocate 4 KB blocks, databases use 8 to 16 KB pages, and a one-byte change still costs at least a page program plus metadata. That is why good software batches small writes and logs them sequentially. The array still looks byte-addressable; the device underneath is not.',
        takeaway: 'Small random writes are the enemy of every storage layer. Batching and logging turn thousands of tiny writes into a few sequential block writes, at the cost of a little memory and some delay.',
        views: [
          { kind: 'costchips', items: [
            { label: 'SSD random 4 KB read', value: '~100 µs' },
            { label: 'SSD sequential read', value: '~3–5 GB/s' },
            { label: 'smallest write', value: 'one page (4–16 KB)' },
            { label: 'smallest erase', value: 'one block (hundreds of pages)' },
            { label: 'file system block', value: '4 KB' },
            { label: 'database page', value: '8–16 KB' },
          ] },
          { kind: 'annotation', items: [
            { label: '1-byte write', text: 'Costs a page program plus metadata: the same as a 4 KB write.', tone: 'warn' },
            { label: 'Batching', text: 'Buffer small writes in memory and flush once in a while, or append to a log and apply later.', tone: 'good' },
            { label: 'Why it works', text: 'Sequential writes land in fresh pages and fill blocks evenly, which keeps garbage collection cheap.', tone: 'accent' },
          ] },
        ],
      },
    ],
    takeaways: [
      'A hard disk costs milliseconds per random read because of seek and rotation; an SSD costs microseconds because it is flash with no moving parts.',
      'NAND flash reads and writes pages but erases whole blocks, so a rewrite becomes write-elsewhere, mark-stale, and erase later.',
      'Write amplification, wear levelling and every block/page size above the device all follow from that one rule: storage only moves in quanta.',
    ],
    quiz: {
      q: 'A program changes one byte in the middle of a 4 KB file every second. Why might a flash translation layer do far more than one page write per second?',
      a: 'The new page is written to a fresh location and the old one is marked stale, so each change consumes a page. Once the block is full of stale pages the controller must copy the remaining live pages out, erase the whole block and rewrite them — write amplification. Background garbage collection can therefore turn steady tiny writes into bursts of extra reads and erases.',
    },
  },

  {
    id: 'filesystems',
    title: 'What a File Really Is',
    subtitle: 'A name, a record of metadata, and a list of disk blocks.',
    minutes: 6,
    level: 'Working knowledge',
    diagramLabel: 'File system structure diagrams',
    learn: [
      'How data blocks, inodes and directory entries fit together',
      'Why deleting a file removes its name but not its bytes',
      'What fragmentation and journaling do to a file system',
    ],
    steps: [
      {
        title: 'A file is data plus an inode',
        short: 'Data + inode',
        body: 'On a Unix-style file system a file is two things: its **data**, kept in fixed-size blocks (often 4 KB), and an **inode** — a record holding the size, owner, permissions, timestamps and the list of block addresses that hold the data. The inode has a number. The name you type is not stored in the inode at all.',
        takeaway: 'Separating metadata from data lets the file system find the blocks without reading the contents, and lets several names refer to one set of bytes.',
        remember: 'inode = size + owner + permissions + timestamps + block pointers.',
        views: [
          { kind: 'tree', note: 'The inode is the file’s record card; the blocks hold the actual bytes.', nodes: [
            { depth: 0, kind: 'inode', label: 'inode 4217', meta: 'the file’s record', state: 'on' },
            { depth: 1, kind: 'note', label: 'size', meta: '48,213 bytes' },
            { depth: 1, kind: 'note', label: 'owner · permissions', meta: 'uid 1000 · -rw-r--r--' },
            { depth: 1, kind: 'note', label: 'timestamps', meta: 'mtime · ctime · atime' },
            { depth: 1, kind: 'note', label: 'link count', meta: '1' },
            { depth: 1, kind: 'block', label: 'pointers →', meta: '12 direct, 1 indirect, 1 double-indirect' },
            { depth: 2, kind: 'block', label: 'direct block 918204', meta: 'first 4 KB of the file' },
            { depth: 2, kind: 'block', label: 'direct block 918205', meta: 'next 4 KB' },
            { depth: 2, kind: 'block', label: '…', meta: '11 more direct blocks, then indirect' },
          ] },
        ],
      },
      {
        title: 'Names live in directories',
        short: 'Directories',
        body: 'A directory is a special file whose contents are a table of pairs: a **name** and an **inode number**. Looking up `/home/notes.txt` reads the table in `/`, then in `home`, then opens inode 4217. Two names can point at the same inode (hard links): the inode counts them, and its data is freed only when the count reaches zero.',
        takeaway: 'A name is a pointer, not the file. Renaming just changes a directory entry; linking costs nothing extra; the data is freed only when the last name goes.',
        remember: 'Name → directory entry → inode → blocks.',
        views: [
          { kind: 'tree', nodes: [
            { depth: 0, kind: 'dir', label: '/ (root)', meta: 'directory file' },
            { depth: 1, kind: 'entry', label: '“home”', meta: '→ inode 120' },
            { depth: 2, kind: 'dir', label: '/home', meta: 'directory file' },
            { depth: 2, kind: 'entry', label: '“notes.txt”', meta: '→ inode 4217', state: 'on' },
            { depth: 2, kind: 'entry', label: '“photo.jpg”', meta: '→ inode 8842' },
            { depth: 2, kind: 'entry', label: '“docs”', meta: '→ inode 1203 (a directory)' },
            { depth: 3, kind: 'inode', label: 'inode 4217', meta: 'link count 1 · size 48,213 · 13 blocks' },
          ], note: 'Directories are themselves files: a table of name → inode pairs, stored in the same blocks as any other data.' },
        ],
      },
      {
        title: 'Deleting only unlinks',
        short: 'rm unlinks',
        body: '`rm notes.txt` removes the name → inode entry from the directory and decrements the inode’s link count. When the count reaches zero, the inode and its data blocks are marked free in the allocation bitmap. Nothing overwrites them. That is why recovery tools can still find deleted files, and why deleting a secret is not shredding it: the bytes remain until something else is written there.',
        takeaway: 'Deleting is a metadata edit: instant and reversible until reuse. Shredding, by contrast, means overwriting the data, which is slower and never guaranteed on flash.',
        views: [
          { kind: 'tree', nodes: [
            { depth: 0, kind: 'dir', label: '/home', meta: 'after rm notes.txt' },
            { depth: 1, kind: 'entry', label: '“notes.txt”', meta: 'ENTRY REMOVED', state: 'gone' },
            { depth: 1, kind: 'entry', label: '“photo.jpg”', meta: '→ inode 8842' },
            { depth: 2, kind: 'inode', label: 'inode 4217', meta: 'link count 1 → 0 · marked free', state: 'gone' },
            { depth: 2, kind: 'block', label: 'blocks 918204, 918205 …', meta: 'marked free in the bitmap — bytes still on disk', state: 'stale' },
            { depth: 2, kind: 'note', label: 'until reused', meta: 'the next file written here overwrites them; carving tools can read them before that' },
          ] },
        ],
      },
      {
        title: 'Fragmentation',
        short: 'Fragmentation',
        body: 'Files grow. If the blocks after a file are already taken, the file system gives it blocks somewhere else and records those addresses in the inode. A 100 MB file can end up as thousands of scattered 4 KB pieces. A hard disk then has to seek for each piece; an SSD does not care where a block sits, though it still prefers long contiguous runs for large I/O and for its log-style writes.',
        takeaway: 'Blocks make allocation flexible and file sizes arbitrary; the price is that logical order and physical order can drift apart, which hurts most where seeks are expensive.',
        views: [
          { kind: 'disk', tracks: 5, sectors: 12, hot: [
            { track: 0, sector: 0, state: 'on' }, { track: 0, sector: 1, state: 'on' },
            { track: 1, sector: 2, state: 'on' }, { track: 1, sector: 3, state: 'on' },
            { track: 3, sector: 5, state: 'on' }, { track: 3, sector: 6, state: 'on' },
            { track: 4, sector: 10, state: 'on' }, { track: 2, sector: 8, state: 'on' },
          ], legend: ['one file, eight blocks', 'three separate regions → seeks between pieces'], note: 'The inode lists eight block addresses; nothing says they have to be neighbours.' },
        ],
      },
      {
        title: 'Journaling: survive a crash',
        short: 'Journaling',
        body: 'Changing a file updates several structures: data blocks, the inode, a free-space bitmap. Losing power halfway leaves the file system inconsistent. A **journal** fixes this: the file system first writes what it intends to change and commits that small record, then applies it to the main structures. After a crash it replays committed records and discards the incomplete ones.',
        takeaway: 'Journaling makes metadata updates atomic at the cost of writing each change twice. It protects consistency, not your data — a half-written file can still be lost.',
        views: [
          { kind: 'timeline', total: 14, axis: 'A crash after the journal commit is safe: replay finishes the job. A crash before it is harmless: the change never counted.', markers: [{ at: 8, label: 'power loss' }], lanes: [
            { name: 'data blocks', bars: [{ start: 0, end: 4, tone: 'a', label: 'write new data' }] },
            { name: 'journal', bars: [{ start: 4, end: 6, tone: 'c', label: 'intent' }, { start: 6, end: 8, tone: 'b', label: 'commit' }] },
            { name: 'inode · bitmap', bars: [{ start: 8, end: 8.8, tone: 'd', label: '' }, { start: 9.6, end: 13, tone: 'b', label: 'replayed at boot' }] },
          ], legend: ['tone = which structure is being written'] },
        ],
      },
      {
        title: '“File” is a map',
        short: 'File is a map',
        body: 'So a file is not a thing on disk; it is a **chain of mappings**: name → directory entry → inode → block numbers → physical sectors or pages. Every abstraction above it — open files, memory-mapped files, objects, database tables — sits on this same chain. When storage misbehaves, ask which link is actually broken: the name, the metadata, the block list or the device.',
        takeaway: 'The name, the metadata and the bytes live in different places. That separation buys links, permissions and crash safety, at the price of more lookups and more structures to keep consistent.',
        remember: 'Name → inode → blocks → sectors or pages.',
        views: [
          { kind: 'flow', active: 3, steps: [
            { n: 1, label: 'Name', detail: '/home/notes.txt — a string you type' },
            { n: 2, label: 'Directory entry', detail: '“notes.txt” → inode 4217' },
            { n: 3, label: 'Inode 4217', detail: 'size, owner, permissions, timestamps, block pointers' },
            { n: 4, label: 'Block numbers', detail: '918204, 918205, 918211 …' },
            { n: 5, label: 'Device', detail: 'sectors on a platter or pages in flash' },
          ] },
          { kind: 'costchips', items: [
            { label: 'lookup', value: 'walk directories → read inode → get blocks' },
            { label: 'cache', value: 'dentries + inodes are kept in RAM' },
            { label: 'rename', value: 'edits a directory entry only' },
            { label: 'hard link', value: 'second name, same inode' },
          ] },
        ],
      },
    ],
    takeaways: [
      'A file is an inode (size, owner, permissions, block list) plus data blocks; the name lives in a directory entry that points to the inode.',
      'Deleting removes the name and frees the blocks in the bitmap; the bytes stay until overwritten, which is why recovery works and shredding is hard.',
      'Journaling writes intent before changes so a crash leaves the file system consistent; it protects the map, not the contents you were writing.',
    ],
    quiz: {
      q: 'You `rm` a confidential file on a hard disk and empty the trash. Is the data gone? What would you do instead?',
      a: 'No. The directory entry is removed and the inode and blocks are marked free, but the bytes remain on the platter until something overwrites them. To destroy the data you must overwrite the blocks (and the journal copies), for example with a shredding tool; on an SSD, wear levelling means even overwriting may not reach every physical copy, so rely on full-disk encryption and destroying the key.',
    },
  },

  // =========================================================================
  // MODULE 05 — PROGRAMS & THE OS
  // =========================================================================
  {
    id: 'compiling-running',
    title: 'From Source to Silicon',
    subtitle: 'How text becomes instructions, and why interpreters, compilers and JITs all exist.',
    minutes: 7,
    level: 'Core',
    diagramLabel: 'Compiler and interpreter pipelines',
    learn: [
      'How Python turns source into tokens, an AST, bytecode and an interpreter loop',
      'How C goes through compiler, assembler and linker to a native executable',
      'What optimisers do, and how a JIT mixes interpretation with compilation',
    ],
    steps: [
      {
        title: 'Python: tokens to bytecode',
        short: 'Tokens → bytecode',
        body: 'CPython reads your source as text, splits it into **tokens** (`def`, `add`, `(`, `a` …), parses them into a tree that mirrors the grammar — an **AST** — and compiles that tree to **bytecode**, a list of simple stack-machine instructions. Nothing has run yet. A `.pyc` cache keeps the bytecode so the next import can skip the first three stages.',
        takeaway: 'Bytecode is a portable, pre-parsed form of your program. Parsing once and reusing the result saves time on every start-up.',
        views: [
          { kind: 'flow', active: 3, note: 'Parsing happens once per file; the interpreter loop then runs the bytecode.', steps: [
            { n: 1, label: 'Source text', detail: 'def add(a, b): return a + b' },
            { n: 2, label: 'Tokens', detail: 'def · add · ( · a · , · b · ) · : · return · a · + · b' },
            { n: 3, label: 'AST', detail: 'FunctionDef(add) → arguments(a, b), body: Return(BinOp(a + b))' },
            { n: 4, label: 'Bytecode', detail: 'LOAD_FAST a · LOAD_FAST b · BINARY_OP + · RETURN_VALUE' },
            { n: 5, label: 'Interpreter loop', detail: 'CPython walks the bytecode, one instruction at a time' },
          ] },
        ],
      },
      {
        title: 'The interpreter loop',
        short: 'Interpreter loop',
        body: 'At run time CPython keeps a frame with local variables and a small stack. The loop reads one bytecode instruction, jumps to a case in a big C `switch`, and executes it. So `5 + 7` becomes three bytecode instructions and three trips around that loop. That dispatch overhead is why interpreted code is typically several times slower than compiled code doing the same work.',
        takeaway: 'An interpreter is a program that walks another program. Generality and portability are the win; the dispatch cost on every instruction is the price.',
        remember: 'An interpreter is a program that walks another program.',
        views: [
          { kind: 'code', label: 'CPython’s interpreter loop, simplified', wrap: true, lines: [
            'for (;;) {',
            '  op = code[pc++];                       // fetch the next bytecode',
            '  switch (op) {',
            '    case LOAD_FAST: push(locals[code[pc++]]); break;',
            '    case BINARY_OP: b = pop(); a = pop(); push(a + b); break;',
            '    case RETURN_VALUE: return pop();',
            '  }',
            '}',
          ] },
          { kind: 'cells', rows: [{ label: '5 + 7 in CPython bytecode', cells: [
            { label: 'LOAD_FAST', value: '5' },
            { label: 'LOAD_FAST', value: '7' },
            { label: 'BINARY_OP +', value: '12' },
            { label: 'RETURN_VALUE', value: '12', state: 'on' },
          ], note: 'Four bytecode instructions; each one is a trip through the C switch.' }] },
        ],
      },
      {
        title: 'C: compiler, assembler, linker',
        short: 'Compile & link',
        body: 'A C compiler translates the whole file ahead of time. It checks types, optimises, and emits **assembly** text; the **assembler** encodes each line into machine-code bytes inside an object file. A **linker** then joins your object files with libraries such as `printf`, resolves addresses and writes one executable. When you run it, the CPU executes those bytes directly — no interpreter in between.',
        takeaway: 'Building ahead of time gives the CPU raw machine code, at the price of a build step and a binary tied to one instruction set and operating system.',
        remember: 'Source → compiler → assembly → assembler → object files → linker → executable.',
        views: [
          { kind: 'flow', active: 4, note: 'Every stage runs on your machine before the program ever starts.', steps: [
            { n: 1, label: 'C source', detail: 'int add(int a, int b) { return a + b; }' },
            { n: 2, label: 'Compiler', detail: 'checks types, optimises, emits assembly text' },
            { n: 3, label: 'Assembly', detail: 'add eax, edx · ret' },
            { n: 4, label: 'Assembler', detail: 'encodes each line as machine-code bytes → add.o' },
            { n: 5, label: 'Linker', detail: 'joins add.o with libraries, fixes addresses → ./app' },
          ] },
          { kind: 'code', label: 'The bytes that finally run', lines: [
            '; x86-64 assembly',
            'add:',
            '  lea  eax, [rdi + rsi]   ; eax = a + b',
            '  ret                     ; return',
            '',
            '; machine code (object file):  8D 04 37 C3   → four bytes',
          ] },
        ],
      },
      {
        title: 'Optimisers earn their keep',
        short: 'Optimisation',
        body: 'Compilers do not translate line by line; they understand the program. **Constant folding** replaces `24 * 60 * 60` with `86400` at compile time. **Inlining** copies a small function into its caller, which exposes more constants to fold. Dead code disappears. All of this is free at run time because it was paid for when you built — and it is why debug builds are slower than release builds.',
        takeaway: 'Optimisation moves work from run time to build time. It only helps the paths the compiler can see; pointer aliasing and unknown function calls block it.',
        views: [
          { kind: 'code', label: 'Before and after: the same result, less work', wrap: true, lines: [
            '// before',
            'int seconds = 24 * 60 * 60;',
            'int twice(int x) { return x + x; }',
            'int y = twice(21);',
            '',
            '// what an optimiser may emit',
            'int seconds = 86400;    // constant folding: 24 * 60 * 60 is known at compile time',
            'int y = 42;             // inlining twice(), then folding 21 + 21',
          ] },
          { kind: 'annotation', items: [
            { label: 'Constant folding', text: 'Expressions made of literals are computed once, at compile time.', tone: 'accent' },
            { label: 'Inlining', text: 'Small functions are copied into callers, removing a call and exposing more to fold.', tone: 'good' },
            { label: 'Dead code', text: 'Branches that can never run, and values nothing reads, are deleted.', tone: 'warn' },
          ] },
        ],
      },
      {
        title: 'Interpreted vs compiled',
        short: 'Which is faster?',
        body: 'Interpreted languages start in milliseconds and run anywhere an interpreter exists, but pay overhead on every operation — often 2 to 10 times slower. Compiled programs run at full speed but need a build step and a target architecture. Bytecode virtual machines sit in between, and just-in-time compilers try to get both. There is no free option — only a choice of which cost you would rather pay.',
        takeaway: 'Start-up time, peak speed and portability pull against each other. The right choice depends on whether your program runs for 50 ms or 5 hours.',
        views: [
          { kind: 'annotation', items: [
            { label: 'Compiled', text: 'Build once, then the CPU runs the bytes directly. Fast steady state; slow to rebuild; one architecture per binary.', tone: 'accent' },
            { label: 'Interpreted', text: 'The interpreter performs each instruction. Instant start, fully portable, slower every step.', tone: 'warn' },
            { label: 'Bytecode + VM', text: 'A portable instruction stream, parsed once. Faster to start than re-parsing source; still slower than machine code.', tone: 'good' },
            { label: 'JIT', text: 'Interpret first, compile hot functions to native code while running, deoptimise if assumptions break.', tone: 'good' },
          ] },
        ],
      },
      {
        title: 'JIT: compile what is hot',
        short: 'JIT',
        body: 'A just-in-time compiler starts by interpreting — or running quickly generated simple code — and counting. When a function has run more than about 1,000 times, the engine compiles it to optimised machine code for the exact CPU it is on, using the types it has actually seen. If a later call passes a different type, it deoptimises and falls back. That is why a warm JavaScript loop can approach native speed, and why benchmarks need warming up.',
        takeaway: 'A JIT bets on your program’s hot paths and on the types it has seen. The bet pays off on long-running code and is wasted — or undone with a deoptimisation — on short or unpredictable code.',
        remember: 'Profile first, then compile what runs most.',
        views: [
          { kind: 'timeline', total: 19, axis: 'Time →. The engine watches, compiles the hot path once, then runs native code until a type changes.', markers: [{ at: 5, label: 'hot threshold' }, { at: 16, label: 'unexpected type' }], lanes: [
            { name: 'interpreter', bars: [{ start: 0, end: 5, tone: 'a', label: 'run + count' }, { start: 16, end: 19, tone: 'a', label: 'deopt' }] },
            { name: 'JIT compiler', bars: [{ start: 5, end: 9, tone: 'c', label: 'compile loop' }] },
            { name: 'optimised code', bars: [{ start: 9, end: 16, tone: 'b', label: 'native speed' }] },
          ], legend: ['interpreter', 'JIT compiler', 'optimised machine code'] },
        ],
      },
    ],
    takeaways: [
      'An interpreter parses source once, then walks tokens, an AST or bytecode and performs each instruction itself — portable, with dispatch overhead on every step.',
      'A compiler translates everything ahead of time through assembly, an assembler and a linker into machine code that runs directly, with optimisations like constant folding and inlining applied at build time.',
      'A JIT blends the two: it profiles, compiles hot functions to native code for the current machine and observed types, and falls back when those assumptions break.',
    ],
    quiz: {
      q: 'A Python function called once takes 40 ms for a small task; the same task in C takes 0.4 ms. Name one reason for the gap and one situation where Python would still be the better choice.',
      a: 'Python executes bytecode through an interpreter loop (and every operation on an object costs extra dispatch), while C runs native machine code compiled and optimised ahead of time. Python is the better choice when the task is dominated by I/O or library calls written in C, when development time matters more than run time, or when the program is short-lived enough that start-up and build time dominate.',
    },
  },

  {
    id: 'processes-threads',
    title: 'Processes, Threads, Switches',
    subtitle: 'What the operating system pretends each program has to itself.',
    minutes: 7,
    level: 'Working knowledge',
    diagramLabel: 'Process, thread and scheduling diagrams',
    learn: [
      'What a process owns: an address space, open files, registers and an identity',
      'How a timer interrupt and a context switch create the illusion of simultaneity',
      'What threads share, what they do not, and why shared memory produces races',
    ],
    steps: [
      {
        title: 'A process is a program plus an illusion',
        short: 'A process',
        body: 'A **process** is a running program plus the state the operating system keeps for it: a private address space (code, heap, stacks, mapped files), a table of open files, its registers, and an identity — pid, user, permissions. Two processes are isolated by default: one cannot read the other’s memory without asking the kernel, which checks first. At least one thread runs inside every process.',
        takeaway: 'Isolation is the feature: one process crashing or misbehaving cannot easily corrupt another. The price is that sharing anything between processes requires the kernel.',
        views: [
          { kind: 'tree', note: 'Everything the kernel needs to stop this process now and resume it later.', nodes: [
            { depth: 0, kind: 'dir', label: 'Process 4821 — “python app.py”' },
            { depth: 1, kind: 'note', label: 'address space', meta: 'code · heap · stacks · mapped files', state: 'on' },
            { depth: 1, kind: 'note', label: 'open files', meta: '0 → keyboard · 1 → terminal · 3 → app.db' },
            { depth: 1, kind: 'note', label: 'registers', meta: 'saved PC, stack pointer, flags at every switch' },
            { depth: 1, kind: 'note', label: 'identity', meta: 'pid 4821 · uid 1000 · permissions' },
            { depth: 1, kind: 'note', label: 'threads', meta: 'at least one; each has its own stack and registers' },
          ] },
        ],
      },
      {
        title: 'One CPU, many processes',
        short: 'Timer + switch',
        body: 'A single core runs one thread at a time. To make many processes seem simultaneous, a hardware timer interrupts the CPU every 1 to 10 ms; the kernel saves the current registers and stack pointer, picks the next runnable thread, restores its state, and jumps back into it. A **context switch** costs roughly 1 to 10 µs, plus slower caches afterwards. Too-frequent switches waste time; too-rare switches make the machine feel stuck.',
        takeaway: 'The operating system buys responsiveness with switches. Each one is cheap but not free, and it leaves the caches colder — so the scheduler batches work and picks a time slice.',
        remember: 'Scheduling is preemptive only because the timer interrupts keep firing.',
        views: [
          { kind: 'timeline', total: 17, axis: 'Time →. Each coloured stretch is a few milliseconds on one core; the kernel runs in between.', markers: [{ at: 4, label: 'timer' }, { at: 8, label: 'timer' }, { at: 12, label: 'timer' }, { at: 16, label: 'timer' }], lanes: [
            { name: 'Process A', bars: [{ start: 0, end: 4, tone: 'a', label: 'running' }, { start: 8, end: 12, tone: 'a', label: 'running' }] },
            { name: 'Process B', bars: [{ start: 4, end: 8, tone: 'b', label: 'running' }, { start: 12, end: 16, tone: 'b', label: 'running' }] },
            { name: 'Kernel', bars: [{ start: 4, end: 4.5, tone: 'c', label: '' }, { start: 8, end: 8.5, tone: 'c', label: '' }, { start: 12, end: 12.5, tone: 'c', label: '' }, { start: 16, end: 16.5, tone: 'c', label: '' }] },
          ], legend: ['Process A', 'Process B', 'kernel: context switch'] },
          { kind: 'cells', rows: [{ label: 'What the switch swaps', cells: [
            { label: 'A saved', value: 'PC 0x4012A0 · SP 0x7FFC91 · R0–R15 · flags Z=0' },
            { label: 'B loaded', value: 'PC 0x10A0 · SP 0x7FFD40 · R0–R15 · flags Z=1', state: 'on' },
            { label: 'page table', value: 'A’s → B’s' },
          ] }] },
        ],
      },
      {
        title: 'What a context switch saves',
        short: 'What it saves',
        body: 'The switch is mostly bookkeeping: push the current PC, stack pointer, general registers and flags into the kernel’s record for A; load the same set from B’s record; switch the page-table base register so addresses now mean B’s memory; return. Users see a seamless illusion because they never see the seams — only the 1–10 µs gaps and the colder caches.',
        takeaway: 'A context switch is cheap in instructions and expensive in side effects: TLB and cache misses afterwards can cost far more than the switch itself.',
        remember: 'Save registers → swap page table → restore registers → return.',
        views: [
          { kind: 'cells', rows: [
            { label: 'Saved in the kernel for Process A', cells: [
              { label: 'PC', value: '0x4012A0' }, { label: 'SP', value: '0x7FFC91' }, { label: 'general regs', value: '16 values' }, { label: 'flags', value: 'Z=0', state: 'on' },
            ] },
            { label: 'Restored for Process B', cells: [
              { label: 'PC', value: '0x10A0', state: 'on' }, { label: 'SP', value: '0x7FFD40', state: 'on' }, { label: 'general regs', value: '16 values', state: 'on' }, { label: 'flags', value: 'Z=1', state: 'on' },
            ] },
          ], note: 'Plus one privileged step: load B’s page-table address into the CPU so virtual addresses resolve to B’s memory.' },
        ],
      },
      {
        title: 'Threads share the address space',
        short: 'Threads',
        body: '**Threads** are the same process with several instruction streams. They share one address space, so a pointer or global written by one is immediately visible to the others — no kernel copies, and switching between threads costs less than switching processes because the page table stays put. The price: nothing keeps them out of each other’s data, or off each other’s assumptions.',
        takeaway: 'Threads give cheap sharing and cheap switches; separate processes give isolation at the cost of copying. Pick threads when the data really is shared and you can protect it.',
        remember: 'Threads share: code, heap, globals, open files. Each thread has its own stack, registers and PC.',
        views: [
          { kind: 'tree', nodes: [
            { depth: 0, kind: 'dir', label: 'One process, two threads' },
            { depth: 1, kind: 'note', label: 'shared', meta: 'code · heap · globals · open files', state: 'on' },
            { depth: 1, kind: 'note', label: 'Thread 1', meta: 'own stack · own registers · own PC' },
            { depth: 1, kind: 'note', label: 'Thread 2', meta: 'own stack · own registers · own PC' },
            { depth: 2, kind: 'note', label: 'visible to both', meta: 'a pointer or global written by one is seen by the other immediately' },
          ], note: 'A thread switch keeps the page table: that is why it is cheaper than a process switch.' },
        ],
      },
      {
        title: 'The race',
        short: 'Races',
        body: '`counter++` is not one operation. If thread A loads 41, the timer fires, and thread B also loads 41, both add one and both store 42: one increment vanishes. Threads share memory without protection, so any data touched by more than one thread needs a lock or an atomic operation. Those bring their own costs — waiting, contention, and the risk of deadlock.',
        takeaway: 'Shared memory is fast and unguarded. Protection — mutexes, atomics — buys correctness with waiting; the art is sharing as little as possible.',
        remember: 'If two threads can touch it and at least one writes, it needs a rule.',
        views: [
          { kind: 'code', label: 'What counter++ compiles to', lines: [
            '// two threads, one counter, expected final value 2,000,000',
            'counter++;',
            '',
            '// roughly three machine instructions:',
            'load  r1, [counter]    ; both threads read 41',
            'add   r1, 1            ; both compute 42',
            'store [counter], r1    ; both write 42 — one increment vanished',
          ] },
          { kind: 'timeline', total: 11, axis: 'An interleaving that loses an update. Nothing forces this order — and nothing forbids it either.', lanes: [
            { name: 'Thread A', bars: [{ start: 0, end: 2, tone: 'a', label: 'load 41' }, { start: 3, end: 5, tone: 'a', label: 'add → 42' }, { start: 9, end: 11, tone: 'a', label: 'store 42' }] },
            { name: 'Thread B', bars: [{ start: 2, end: 4, tone: 'b', label: 'load 41' }, { start: 5, end: 7, tone: 'b', label: 'add → 42' }, { start: 7, end: 9, tone: 'b', label: 'store 42' }] },
          ], legend: ['each thread is correct alone', 'together they write 42 twice'] },
        ],
      },
      {
        title: 'Concurrency is mostly interleaving',
        short: 'Interleaving',
        body: 'Even with 8 or 16 cores, a program with hundreds of threads is mostly time-sliced: each core still runs one thread at a time and switches. True parallelism happens only as far as cores exist, and only for threads that are runnable at that moment. So a correct concurrent program must be correct for every possible interleaving, not just the one your laptop happened to produce today.',
        takeaway: 'Threads are cheaper to create and switch than processes and share data without copying, but every shared byte needs a rule. Processes cost copying and buy isolation.',
        views: [
          { kind: 'timeline', total: 12, axis: 'Two threads, two cores: they overlap only while both are runnable. Everything else is still interleaving.', lanes: [
            { name: 'Core 1', bars: [{ start: 0, end: 4, tone: 'a', label: 'Thread A' }, { start: 4, end: 8, tone: 'b', label: 'Thread B' }, { start: 8, end: 12, tone: 'a', label: 'Thread A' }] },
            { name: 'Core 2', bars: [{ start: 0, end: 3, tone: 'c', label: 'kernel / other' }, { start: 3, end: 7, tone: 'b', label: 'Thread B' }, { start: 7, end: 12, tone: 'c', label: 'other work' }] },
          ], legend: ['true overlap only on separate cores', 'one core = one thread at a time'] },
          { kind: 'costchips', items: [
            { label: 'thread switch', value: '~0.1–1 µs' },
            { label: 'process switch', value: '~1–10 µs + TLB' },
            { label: 'threads share', value: 'address space' },
            { label: 'processes share', value: 'nothing by default' },
          ] },
        ],
      },
    ],
    takeaways: [
      'A process is a program plus a private address space, open files, registers and identity; the kernel switches between processes on timer interrupts to create the illusion of simultaneity.',
      'A context switch saves and restores registers and swaps the page table — cheap in instructions, costly in cold caches; threads skip the page-table swap and therefore switch faster.',
      'Threads share code, heap, globals and files, while each keeps its own stack and registers; any shared data written by two threads needs a lock or atomic operation.',
    ],
    quiz: {
      q: 'Two threads in the same process each run `counter++` one million times. The final value is sometimes less than 2,000,000. Explain why, and name one fix.',
      a: '`counter++` is load, add, store. If both threads load the same value before either stores, one update overwrites the other. Nothing in the shared address space prevents that interleaving. Fixes: guard the increment with a mutex or perform it as a single atomic operation (fetch-and-add); or give each thread its own counter and sum them at the end.',
    },
  },

  {
    id: 'kernel-syscalls',
    title: 'The Kernel’s Door',
    subtitle: 'Why your program cannot touch the hardware, and how it asks nicely instead.',
    minutes: 6,
    level: 'Working knowledge',
    diagramLabel: 'User and kernel mode diagrams',
    learn: [
      'What user mode and kernel mode each allow',
      'How a syscall works: number and arguments in registers, trap, kernel runs, returns',
      'Why almost every I/O goes through the kernel, and why programs buffer instead of reading one byte at a time',
    ],
    steps: [
      {
        title: 'Two modes',
        short: 'Two modes',
        body: 'Every modern CPU has privilege levels. Your code runs in **user mode**: it can compute, read and write its own memory and jump within its own code, but instructions that touch page tables, interrupt flags or device registers are rejected by hardware. The kernel runs in **kernel mode** with those powers. The CPU checks the current mode on every privileged instruction, and the check is not something software can bypass.',
        takeaway: 'Hardware enforces the boundary, so a buggy app cannot accidentally (or deliberately) reprogram the disk. The price is that every legitimate request must go through a narrow, slower doorway.',
        remember: 'User mode: compute. Kernel mode: control.',
        views: [
          { kind: 'annotation', items: [
            { label: 'User mode', text: 'Your program. Arithmetic, its own memory, function calls. Touching hardware or page tables → the CPU raises a fault.', tone: 'accent' },
            { label: 'Kernel mode', text: 'The operating system. Maps memory, programs devices, handles interrupts, manages processes and files.', tone: 'warn' },
            { label: 'The boundary', text: 'A single privilege bit in the CPU, checked in hardware on every privileged instruction. Not a convention — an enforcement.', tone: 'good' },
          ] },
        ],
      },
      {
        title: 'The syscall is a doorway',
        short: 'The doorway',
        body: 'A **syscall** is a controlled mode switch. On x86-64 Linux, user code puts a number identifying the call in `RAX`, puts up to six arguments in `RDI`, `RSI`, `RDX`, `R10`, `R8`, `R9`, and executes the `syscall` instruction. The CPU switches to kernel mode and jumps to a fixed entry point. The kernel checks the arguments, does the work, and returns the result in `RAX`.',
        takeaway: 'A fixed calling convention plus one trap instruction is the entire interface to the operating system. Simple and rigid by design: the kernel can validate every argument.',
        remember: 'Syscall = number + arguments in registers + trap.',
        views: [
          { kind: 'flow', active: 2, note: 'The handler is chosen by the number in RAX from a fixed table — user code cannot jump to an arbitrary kernel address.', steps: [
            { n: 1, label: 'Syscall number in RAX', detail: 'RAX = 1 → write, on x86-64 Linux' },
            { n: 2, label: 'Arguments in registers', detail: 'RDI = 1 (stdout) · RSI = address of the bytes · RDX = length' },
            { n: 3, label: 'Trap: the syscall instruction', detail: 'CPU switches to kernel mode and jumps to the kernel’s fixed entry point' },
            { n: 4, label: 'Kernel checks, performs, returns', detail: 'writes the bytes to the terminal; puts the byte count in RAX' },
            { n: 5, label: 'Back in user mode', detail: 'execution resumes at the next instruction' },
          ] },
          { kind: 'cells', rows: [{ label: 'Registers just before the trap', cells: [
            { label: 'RAX', value: '1  (write)', state: 'on' },
            { label: 'RDI', value: '1  (stdout)' },
            { label: 'RSI', value: '0x7FFC10  “hi\\n”' },
            { label: 'RDX', value: '3' },
          ] }] },
        ],
      },
      {
        title: 'The kernel checks everything',
        short: 'Kernel checks',
        body: 'Entering the kernel does not mean trusting the caller. `read(fd, buf, count)` must confirm that the descriptor belongs to this process and is open for reading, that the buffer lies in the process’s own memory and is writable for `count` bytes, and that `count` is sane. If any check fails, the call returns an error code such as `EBADF` or `EFAULT` instead of doing the work. The doorway is narrow on purpose.',
        takeaway: 'Every syscall is an attacker-controlled boundary. The kernel validates, never trusts, and reports failure with an error number rather than crashing the caller.',
        views: [
          { kind: 'cells', rows: [{ label: 'What read(fd = 3, buf = 0x7F2A1000, count = 4096) checks', cells: [
            { label: 'fd 3', value: 'open in this process? · readable?', state: 'on' },
            { label: 'buf … buf+4096', value: 'mapped in this process? · writable?', state: 'on' },
            { label: 'count', value: 'not negative · not absurdly large', state: 'on' },
          ], note: 'Pass → copy the bytes, return how many. Fail → return −1 and set errno (EBADF, EFAULT, EINVAL).' }] },
          { kind: 'costchips', items: [
            { label: 'EBADF', value: 'bad or closed descriptor' },
            { label: 'EFAULT', value: 'buffer not yours to write' },
            { label: 'EINVAL', value: 'argument out of range' },
            { label: 'EINTR', value: 'interrupted by a signal' },
          ] },
        ],
      },
      {
        title: 'Open, read, write: all syscalls',
        short: 'All syscalls',
        body: 'Almost everything your program does to the outside world is a syscall: `open`, `read`, `write`, `close`, `stat`, `mmap`, `socket`, `fork`, `execve`, `exit`. Even printing a line goes through `write`. The C library wraps each one in an ordinary function that loads the registers and executes the trap, so in C it looks like a normal call — but the cost is a trip into the kernel and back.',
        takeaway: 'The libc wrapper makes syscalls look like function calls; underneath, the same register-and-trap ritual happens for every file, socket and process operation.',
        remember: 'If it touches a file, a socket, a process or the clock, it is a syscall.',
        views: [
          { kind: 'code', label: 'Looks like C; is really a trap per line', wrap: true, lines: [
            'int fd = open("/etc/hosts", O_RDONLY);  // syscall 2   → fd or −1',
            'ssize_t n = read(fd, buf, 4096);        // syscall 0   → bytes read',
            'ssize_t m = write(1, buf, n);           // syscall 1   → bytes written',
            'close(fd);                              // syscall 3',
            'void *p = mmap(NULL, 4096, PROT_READ, MAP_PRIVATE, fd, 0);  // syscall 9',
          ] },
          { kind: 'annotation', items: [
            { label: 'Files', text: 'open · read · write · close · stat · mmap · unlink', tone: 'accent' },
            { label: 'Network', text: 'socket · bind · listen · accept · connect · sendto · recvfrom', tone: 'good' },
            { label: 'Processes', text: 'fork · clone · execve · wait4 · exit · kill · pipe', tone: 'warn' },
          ] },
        ],
      },
      {
        title: 'Why buffering exists',
        short: 'Buffering',
        body: 'If `fgetc` made one `read` syscall per character, reading a 1 MB file would mean over a million crossings and a million kernel lookups — hundreds of milliseconds for what should take a fraction of one. Instead the C library reads a 4 KB block once and hands out characters from its own buffer. Standard output is buffered the same way: it flushes when the buffer fills, on newline for a terminal, or on `fflush`.',
        takeaway: 'Buffering trades a little memory and some delay for thousands of times fewer kernel crossings. The catch is that data can sit in the buffer unseen until it is flushed.',
        remember: 'One syscall per block, not per byte.',
        views: [
          { kind: 'costchips', items: [
            { label: 'one read syscall', value: '~0.2–2 µs plus the work' },
            { label: '1 MB file, 1 byte per read', value: '1,048,576 syscalls', tone: 'bad' },
            { label: '4 KB buffer, 1 MB file', value: '256 syscalls', tone: 'good' },
            { label: '64 KB buffer, 1 MB file', value: '16 syscalls', tone: 'good' },
          ] },
          { kind: 'code', label: 'What a buffered reader does', lines: [
            'fgetc(f):',
            '  if buffer is empty:',
            '      read(fd, buffer, 4096)   ← one syscall fills 4,096 characters',
            '  return buffer[pos++]         ← the next 4,095 calls cost nothing',
          ] },
        ],
      },
      {
        title: 'Every crossing costs',
        short: 'Cost per crossing',
        body: 'A syscall costs a mode switch, argument validation, the actual work, and usually a copy between kernel and user memory. Depending on the machine that is roughly 0.2 to 2 µs plus the I/O itself. Cheap in isolation, ruinous in a loop. The kernel exists to make hardware safe to share among processes; the syscall is the price of that safety, and well-written programs pay it in batches.',
        takeaway: 'Protection is paid for per crossing. Fewer, larger syscalls — buffers, `mmap`, batching, `io_uring` — keep the door from becoming the bottleneck.',
        remember: 'Protection is paid for per crossing; batch your crossings.',
        views: [
          { kind: 'timeline', total: 12, axis: 'Time →. Two buffered reads cost two crossings; one byte per read would be 8,192 crossings for the same 8 KB.', lanes: [
            { name: 'User', bars: [{ start: 0, end: 2, tone: 'a', label: '' }, { start: 5, end: 7.5, tone: 'a', label: 'use 4 KB' }, { start: 10.5, end: 12, tone: 'a', label: '' }] },
            { name: 'Kernel', bars: [{ start: 2, end: 5, tone: 'c', label: 'read + copy 4 KB' }, { start: 7.5, end: 10.5, tone: 'c', label: 'read + copy 4 KB' }] },
          ], legend: ['user mode', 'kernel mode'] },
          { kind: 'flow', active: 2, note: 'Each one of these stages happens on every syscall, even for a 1-byte read.', steps: [
            { n: 1, label: 'Mode switch into the kernel', detail: 'saves state, switches privilege' },
            { n: 2, label: 'Dispatch and validate the arguments', detail: 'descriptor table lookup, buffer bounds, flags' },
            { n: 3, label: 'Do the work, copy the data', detail: 'file system, device driver, or just a memory copy between kernel and user space' },
            { n: 4, label: 'Return to user mode', detail: 'result or error code in RAX' },
          ] },
        ],
      },
    ],
    takeaways: [
      'User mode and kernel mode are enforced by the CPU; apps reach hardware only by asking the kernel through the syscall instruction.',
      'A syscall passes a number and arguments in registers, traps into the kernel, which validates everything and returns a result or an errno.',
      'Every crossing costs a mode switch, checks and often a copy — so programs buffer I/O and batch syscalls instead of reading one byte at a time.',
    ],
    quiz: {
      q: 'A student replaces `fread(buf, 1, 4096, f)` with 4,096 calls to `fgetc(f)` to read the same data. Why is the second version not 4,096 times slower?',
      a: 'Because `fgetc` reads from stdio’s internal buffer. The first `fgetc` triggers one 4 KB `read` syscall, which fills the buffer, and the next 4,095 calls take characters from user-space memory without entering the kernel. Only if the student bypassed stdio and called the raw `read(fd, &c, 1)` syscall would each byte cost a full kernel crossing.',
    },
  },

  {
    id: 'interrupts',
    title: 'Who Actually Runs Your App',
    subtitle: 'Your program never has the CPU to itself — something is always tapping it on the shoulder.',
    minutes: 6,
    level: 'Working knowledge',
    diagramLabel: 'Interrupt and event loop timelines',
    learn: [
      'What an interrupt is, and the path from a key press to the kernel handler',
      'How events reach your app through a queue and an event loop',
      'Why timers, polling and preemption are all interrupt stories',
    ],
    steps: [
      {
        title: 'Devices cannot wait for you',
        short: 'Devices raise IRQs',
        body: 'A keyboard controller has a buffer of a few dozen bytes. If nobody reads it for a while, the next key press is lost. The CPU, meanwhile, is busy running your loop and has no idea a key was pressed. So the device raises an **interrupt request** — a wire to the interrupt controller that says “something needs attention” — and the CPU notices at the end of the current instruction.',
        takeaway: 'Interrupts let slow devices signal a fast CPU without being polled. The device is never ignored for long, and the CPU never wastes time asking.',
        remember: 'An interrupt is a device’s way of knocking.',
        views: [
          { kind: 'timeline', total: 9, axis: 'The keyboard cannot pause your loop, so it raises a signal and the CPU detours for a few microseconds.', markers: [{ at: 4, label: 'key pressed · IRQ 1' }], lanes: [
            { name: 'CPU', bars: [{ start: 0, end: 4, tone: 'a', label: 'your app runs' }, { start: 4, end: 6, tone: 'c', label: 'kernel handler' }, { start: 6, end: 9, tone: 'a', label: 'your app resumes' }] },
            { name: 'Keyboard', bars: [{ start: 3.6, end: 4, tone: 'd', label: '' }, { start: 4, end: 6, tone: 'b', label: 'scan code held' }] },
          ], legend: ['app', 'keyboard buffer', 'kernel handler'] },
        ],
      },
      {
        title: 'From IRQ to handler',
        short: 'IRQ → handler',
        body: 'The CPU finishes the instruction it is executing, saves just enough state, masks further interrupts on this core, and jumps to the handler the kernel registered for that interrupt number. The handler reads the byte from the device, turns it into an event such as “key `a` went down”, puts that event in a queue, acknowledges the interrupt, and returns. The interrupted code resumes where it stopped.',
        takeaway: 'Handlers are short by design: grab the data, queue the real work, get out. Long work is deferred so no other interrupt is missed while one is being served.',
        remember: 'IRQ → kernel handler → queue → app event loop.',
        views: [
          { kind: 'flow', active: 3, note: 'Interrupts are taken between instructions, so the interrupted code never sees a half-executed instruction.', steps: [
            { n: 1, label: 'Device raises IRQ 1', detail: 'the keyboard controller asserts its interrupt line' },
            { n: 2, label: 'CPU finishes the current instruction', detail: 'then samples the interrupt lines' },
            { n: 3, label: 'CPU looks up the handler', detail: 'interrupt vector → the kernel’s keyboard driver' },
            { n: 4, label: 'Kernel handler runs', detail: 'reads the scancode, maps it to a key, queues a keydown event, acknowledges' },
            { n: 5, label: 'Interrupted code resumes', detail: 'your app never knows — except for a few lost microseconds' },
          ] },
          { kind: 'cells', rows: [{ label: 'The event the handler queues', cells: [
            { label: 'type', value: 'keydown' }, { label: 'key', value: 'a' }, { label: 'code', value: 'KeyA' }, { label: 'time', value: '1,204.318 ms', state: 'on' },
          ] }] },
        ],
      },
      {
        title: 'The event queue and the event loop',
        short: 'Event loop',
        body: 'Browsers and most apps keep a queue of pending input and timer events. The **event loop** takes one task at a time and calls your listeners. Between events your code is not running — it is waiting for the kernel to summon it. That is why an event listener must be short: while it runs, no key press is dispatched, no repaint happens, and the page feels frozen.',
        takeaway: 'Event-driven code is inverted control: the framework calls you. The reward is that idle costs nothing; the constraint is that you must never hold the thread for long.',
        remember: 'Your app is not “always running”. It is summoned when the queue has something for it.',
        views: [
          { kind: 'timeline', total: 11, axis: 'Your code runs only in short turns. Between them the thread sleeps inside the event loop.', markers: [{ at: 0, label: 'key a' }, { at: 6, label: 'key b' }], lanes: [
            { name: 'Kernel', bars: [{ start: 0, end: 1.8, tone: 'c', label: 'handler' }, { start: 6, end: 7.8, tone: 'c', label: 'handler' }] },
            { name: 'Event queue', bars: [{ start: 1.8, end: 3.2, tone: 'd', label: 'queued' }, { start: 7.8, end: 9.2, tone: 'd', label: 'queued' }] },
            { name: 'Your listener', bars: [{ start: 3.2, end: 4.8, tone: 'a', label: 'runs' }, { start: 9.2, end: 10.8, tone: 'a', label: 'runs' }] },
          ], legend: ['kernel IRQ handler', 'event queue', 'your listener'] },
        ],
      },
      {
        title: 'Polling vs interrupts',
        short: 'Poll vs IRQ',
        body: 'The alternative to interrupts is **polling**: the CPU checks each device in turn, again and again. Polling is simple and can be very fast when events arrive constantly — some high-rate network cards poll on purpose. But an idle poll loop burns a whole core, and a busy loop may not check the keyboard soon enough. Interrupts flip the cost: no work while idle, a small fixed price per event.',
        takeaway: 'Poll when events are frequent and predictable; take interrupts when they are rare and latency-sensitive. Real systems mix both and switch under load.',
        views: [
          { kind: 'costchips', items: [
            { label: 'polling loop', value: '“any key yet? … any key yet?” — burns a core while idle', tone: 'warn' },
            { label: 'interrupt', value: 'zero cost while idle, a handler run per event', tone: 'good' },
            { label: 'polling wins when', value: 'events arrive constantly, or there is no interrupt controller' },
            { label: 'interrupts win when', value: 'events are rare and latency matters' },
          ] },
          { kind: 'timeline', total: 8, axis: 'Polling spends CPU on asking; interrupts spend it only on answering.', lanes: [
            { name: 'Polling', bars: [{ start: 0, end: 1, tone: 'd', label: 'check' }, { start: 1, end: 2, tone: 'd', label: 'check' }, { start: 2, end: 3, tone: 'd', label: 'check' }, { start: 3, end: 4, tone: 'd', label: 'check' }, { start: 4, end: 5, tone: 'd', label: 'check' }, { start: 5, end: 6, tone: 'd', label: 'check' }, { start: 6, end: 7, tone: 'd', label: 'check' }, { start: 7, end: 8, tone: 'd', label: 'check' }] },
            { name: 'Interrupts', bars: [{ start: 3, end: 4.4, tone: 'b', label: 'handler' }] },
          ], legend: ['idle work', 'useful work'] },
        ],
      },
      {
        title: 'The timer interrupt drives scheduling',
        short: 'Timer IRQs',
        body: 'The most important interrupt fires on a clock. Without it, a program that never asks the kernel for anything would keep the CPU forever. With a periodic timer interrupt — often every 1 to 4 ms — the kernel regains control at a known interval, notices the current thread has used its slice, and schedules another. **Preemption**, the operating system’s power to take the CPU back, exists only because the timer keeps tapping the CPU on the shoulder.',
        takeaway: 'A fair scheduler depends on a hardware clock nobody can switch off from user mode. The cost is hundreds of interrupts per second, each one a forced detour.',
        remember: 'No timer interrupt, no preemption, no multitasking.',
        views: [
          { kind: 'timeline', total: 16, axis: 'The clock interrupt is the heartbeat that makes preemption possible.', markers: [{ at: 4, label: 'timer' }, { at: 8, label: 'timer' }, { at: 12, label: 'timer' }, { at: 16, label: 'timer' }], lanes: [
            { name: 'App A', bars: [{ start: 0, end: 4, tone: 'a', label: 'one time slice' }, { start: 8, end: 12, tone: 'a', label: 'one time slice' }] },
            { name: 'App B', bars: [{ start: 4, end: 8, tone: 'b', label: 'one time slice' }, { start: 12, end: 16, tone: 'b', label: 'one time slice' }] },
          ], legend: ['each quantum ends at a timer interrupt'] },
        ],
      },
      {
        title: 'Your app is summoned',
        short: 'Your app is summoned',
        body: 'Put it together: a key arrives, the keyboard raises an interrupt, the kernel handler runs and queues the event, the browser’s event loop dequeues it and calls your listener, your handler returns, and the queue is empty again — so the app sleeps until the next interrupt. Your program does not run continuously; it is called. Programs that respect this keep each task short — under about 16 ms — and let the operating system do the waiting.',
        takeaway: 'An event-driven program hands control back between events: no wasted CPU, but it must never hold on for long. One slow handler delays every event behind it.',
        remember: 'Between interrupts, nothing of yours is running.',
        views: [
          { kind: 'annotation', items: [
            { label: 'Kernel’s job', text: 'Talk to devices, queue events, enforce time slices, wake whoever is waiting.', tone: 'warn' },
            { label: 'Framework’s job', text: 'Run the event loop: pull one task at a time from the queue and call your code.', tone: 'accent' },
            { label: 'Your job', text: 'Handle the event quickly, update state, return. Offload anything slow to a worker or to the OS.', tone: 'good' },
          ] },
          { kind: 'costchips', items: [
            { label: 'one key press', value: '1 IRQ + 1 handler + 1 queued event' },
            { label: 'typical handler', value: 'a few microseconds' },
            { label: 'a 200 ms listener', value: 'drops ~12 frames at 60 Hz', tone: 'bad' },
            { label: 'idle app', value: '0% CPU, waiting on the queue', tone: 'good' },
          ] },
        ],
      },
    ],
    takeaways: [
      'Devices signal the CPU with interrupt requests; the CPU finishes its current instruction, runs the kernel’s handler, and resumes the interrupted code.',
      'Apps see events through a queue and an event loop: your code is summoned per event and must return quickly so the next event and repaint are not delayed.',
      'Polling trades wasted idle CPU for simplicity; the timer interrupt is what lets the kernel preempt running code and share the CPU fairly.',
    ],
    quiz: {
      q: 'A click handler on a page runs a 500 ms synchronous loop. What does the user experience, and what should the handler do instead?',
      a: 'The main thread is inside your listener, so the event loop cannot dequeue the next click, key press or timer, and the browser cannot run the next animation frame: the page freezes for half a second. Instead, break the work into small chunks scheduled with setTimeout / requestIdleCallback, or move it to a Web Worker so the event loop stays free to handle input and paint.',
    },
  },

  {
    id: 'putting-it-together',
    title: 'One Keypress, End to End',
    subtitle: 'Press one key in a web page: here is every layer it passes through.',
    minutes: 8,
    level: 'Core',
    diagramLabel: 'End-to-end keypress journey',
    learn: [
      'Trace one key press through hardware, kernel, browser, engine, renderer and GPU',
      'Connect each stage to the lesson that explains it',
      'See every layer as a simple machine that does one job and hands off',
    ],
    steps: [
      {
        title: 'A key goes down',
        short: 'Key goes down',
        body: 'You press the `a` key. The keyboard controller debounces the contact, works out which key it was, stores the scan code in its small buffer, and raises interrupt request line 1. The CPU is in the middle of a tight JavaScript loop; it finishes the current instruction, notices the interrupt line, and stops. Nothing is lost — the controller holds the byte until someone reads it.',
        takeaway: 'Hardware does not push events into your program; it raises a signal and waits. That decoupling is what lets the CPU run anything at all while a keyboard is attached.',
        views: [
          journey(0),
          { kind: 'timeline', total: 9, axis: 'The app is interrupted mid-loop, microseconds after the key’s contacts close.', markers: [{ at: 3, label: 'IRQ 1' }], lanes: [
            { name: 'CPU core', bars: [{ start: 0, end: 3, tone: 'a', label: 'JS loop instruction…' }, { start: 3, end: 5, tone: 'c', label: 'kernel' }, { start: 5, end: 9, tone: 'a', label: 'app resumes' }] },
          ] },
        ],
      },
      {
        title: 'The kernel takes over',
        short: 'Kernel handler',
        body: 'The CPU switches to kernel mode and jumps through the interrupt vector table to the keyboard driver. The driver reads the scan code over a slow I/O port (x86 port 0x60), translates it into a key event with a timestamp, writes that event into the input subsystem’s queue, and acknowledges the interrupt. Then the kernel restores the interrupted state and returns. The event now sits in memory, waiting for whoever is reading that queue.',
        takeaway: 'The kernel turns a device-specific interrupt into a portable event record. Everything above sees “key `a` pressed at time T”, never a scan code or a port number.',
        views: [
          journey(1),
          { kind: 'cells', rows: [{ label: 'What the handler queues', cells: [
            { label: 'type', value: 'keydown' }, { label: 'key', value: 'a' }, { label: 'code', value: 'KeyA' }, { label: 'time', value: '1,204.318 ms' }, { label: 'readers', value: 'browser process, blocked in read()', state: 'on' },
          ], note: 'The kernel also wakes the process that was sleeping on the input device.' }] },
        ],
      },
      {
        title: 'The browser is woken',
        short: 'Browser wakes',
        body: 'The browser process was blocked in a `read` on the input device. The kernel wakes it, the event loop dequeues the input event, and the browser works out which window, tab and frame has focus. The browser process has its own address space and threads; the renderer that owns your page is a separate process, so the event is serialised and handed over an IPC pipe to the renderer’s main thread.',
        takeaway: 'Browser and renderer are separate processes for safety: a crashed page cannot take the browser down. The price is that every input event crosses a process boundary.',
        views: [
          journey(2),
          { kind: 'timeline', total: 12, axis: 'One input event crosses three contexts before your code sees it.', lanes: [
            { name: 'Kernel', bars: [{ start: 0, end: 1.5, tone: 'c', label: 'IRQ' }, { start: 2.5, end: 4, tone: 'c', label: 'wake' }] },
            { name: 'Browser process', bars: [{ start: 4, end: 7, tone: 'a', label: 'route input' }, { start: 7, end: 8.5, tone: 'a', label: 'IPC' }] },
            { name: 'Renderer main thread', bars: [{ start: 8.5, end: 10, tone: 'b', label: 'queue' }, { start: 10, end: 12, tone: 'b', label: 'listener' }] },
          ], legend: ['kernel', 'browser process', 'renderer (your page)'] },
        ],
      },
      {
        title: 'Your listener runs',
        short: 'Listener runs',
        body: 'The renderer’s event loop dequeues the task and calls your `keydown` listener. If the function has run often enough, the JavaScript engine — V8, SpiderMonkey — has already compiled it to machine code with its JIT and patched the call target; if not, the interpreter walks bytecode. Either way the CPU fetches, decodes and executes one small instruction at a time, exactly as in the toy machine from Module 02.',
        takeaway: 'The engine’s job is to make your function fast without changing its meaning: interpret at first, compile what runs hot, and fall back to the interpreter if assumptions break.',
        views: [
          journey(3),
          { kind: 'code', label: 'Your handler (already JIT-compiled if it is hot)', lines: [
            'function onKey(e) {',
            '  if (e.key !== "a") return;',
            '  count = count + 1;',
            '  out.textContent = "count: " + count;',
            '}',
          ] },
          { kind: 'cpu', phase: 'execute', phaseNote: 'JIT-compiled machine code: load count, add 1, store, test, write textContent', active: ['pc', 'ir', 'regs', 'alu'], pc: 212, ir: 'ADD  R3, R2', regs: [0, 1, 1, 2], z: false, alu: '1 + 1 = 2', aluSub: 'count goes from 1 to 2', note: 'Underneath the engine, it is still fetch → decode → execute.' },
        ],
      },
      {
        title: 'The DOM changes',
        short: 'DOM changes',
        body: 'Your handler sets `textContent`. The DOM tree lives in the renderer’s memory as objects reached by pointers; the JIT-compiled code writes the new string there as bytes. The engine marks that node dirty and schedules a rendering opportunity. Nothing has reached the screen yet: the page’s model of itself is updated, and a frame is now pending. If your handler ran long, that frame would be late.',
        takeaway: 'Changing the DOM only edits in-memory data and schedules work. Batching many changes into one task lets the browser render once instead of many times.',
        views: [
          journey(4),
          { kind: 'tree', nodes: [
            { depth: 0, kind: 'dir', label: 'document' },
            { depth: 1, kind: 'dir', label: 'body' },
            { depth: 2, kind: 'dir', label: '#app' },
            { depth: 3, kind: 'note', label: 'h1', meta: '“Press a key”' },
            { depth: 3, kind: 'note', label: 'p#out', meta: 'textContent: “count: 2”  ← changed, marked dirty', state: 'new' },
            { depth: 3, kind: 'note', label: 'div.hint', meta: '“Try it on the playground”' },
          ], note: 'The renderer holds this tree in its own address space; your code wrote to it through pointers.' },
        ],
      },
      {
        title: 'Layout, paint, composite',
        short: 'Layout & paint',
        body: 'On the next animation frame the rendering pipeline runs: style rules are matched to elements, layout computes a box for each one, paint records colours and glyphs as a list of draw commands, and the compositor splits the page into layers and uploads them to the GPU. Each stage consumes the in-memory result of the previous one. The whole pipeline has about 16.7 ms per frame at 60 Hz.',
        takeaway: 'The pipeline is a small compiler from DOM to draw commands. Touching properties that force layout or paint on every frame is expensive; transforms and opacity can stay on the compositor.',
        views: [
          journey(5),
          { kind: 'timeline', total: 12, axis: 'One frame budget at 60 Hz is 16.7 ms. Here it is shown as 12 units.', lanes: [
            { name: 'Style', bars: [{ start: 0, end: 2.4, tone: 'a', label: 'match rules' }] },
            { name: 'Layout', bars: [{ start: 2.4, end: 5.2, tone: 'b', label: 'compute boxes' }] },
            { name: 'Paint', bars: [{ start: 5.2, end: 8.2, tone: 'c', label: 'draw commands' }] },
            { name: 'Composite', bars: [{ start: 8.2, end: 11.5, tone: 'd', label: 'layers → GPU' }] },
          ], legend: ['style → layout → paint → composite'] },
        ],
      },
      {
        title: 'A pixel changes colour',
        short: 'A pixel lights up',
        body: 'The GPU rasterises the draw commands, reads textures from its own memory, runs a tiny shader program for every pixel, and writes RGB bytes into the framebuffer. The display controller scans that buffer out to the panel sixty times a second. Roughly 10 to 50 ms after your finger moved, a glyph appears — and every layer was a simple machine doing one job and handing off.',
        takeaway: 'No layer understands the whole path. Each is a simple machine with a narrow interface, and that is what makes a system this deep possible to build, test and reason about.',
        remember: 'Every layer is a simple machine doing one job. When something is slow, find which machine is waiting.',
        views: [
          journey(6),
          { kind: 'costchips', items: [
            { label: 'layers crossed', value: 'device → kernel → browser → engine → DOM → renderer → GPU → panel' },
            { label: 'key to pixel', value: '~10–50 ms typical', tone: 'accent' },
            { label: 'frame budget', value: '16.7 ms at 60 Hz' },
            { label: 'next key press', value: 'the same road again', tone: 'good' },
          ] },
          { kind: 'annotation', items: [
            { label: 'Lessons 14–13', text: 'Interrupt → kernel handler → queue → event loop → syscall boundary.', tone: 'warn' },
            { label: 'Lessons 11–8', text: 'JIT compiles your handler; it reads and writes the DOM as pointers into memory.', tone: 'accent' },
            { label: 'Lessons 4–3', text: 'Fetch–decode–execute on the CPU; gates and adders on the GPU; RGB bytes in a framebuffer.', tone: 'good' },
          ] },
        ],
      },
    ],
    takeaways: [
      'A single key press travels through hardware interrupt, kernel driver, event queue, browser process, JS engine, DOM, layout/paint, compositor and GPU before a pixel changes.',
      'Each layer is a simple machine with a narrow hand-off: interrupts, event records, DOM nodes, draw commands, framebuffer bytes — and each maps to a lesson in Modules 02–05.',
      'Performance problems live at the hand-offs; find the layer that is waiting or being asked to do the same work twice, rather than guessing at the one at the top.',
    ],
    quiz: {
      q: 'Name the layers a key press passes through from the keyboard to the screen, in order, and say which lesson explains each hand-off in one phrase.',
      a: 'Keyboard controller raises IRQ 1 (Lesson 14) → kernel driver queues a key event (Lesson 14) → browser process routes it across IPC to the renderer (Lessons 13 and 12) → the event loop calls your JIT-compiled listener (Lessons 11 and 4) → your code writes the DOM (Lesson 8) → style, layout, paint and composite build draw commands (Lesson 4) → the GPU shades pixels into the framebuffer and the display scans them out (Lessons 3 and 7).',
    },
  },
];

/** The seven-stage journey shown in Lesson 15. Hoisted so LESSONS can call it. */
function journey(active) {
  return {
    kind: 'flow',
    active,
    note: 'Use Next to follow one key press through every layer. Each stage links back to the lesson that explains it.',
    steps: [
      { n: 1, label: 'Key press → hardware interrupt', lesson: 'interrupts', lessonTitle: 'Who Actually Runs Your App', tag: 'Lesson 14', detail: 'The keyboard controller buffers the scan code and raises IRQ 1. The CPU finishes its current instruction and takes the interrupt.' },
      { n: 2, label: 'Kernel handler → input event queue', lesson: 'interrupts', tag: 'Lesson 14', detail: 'The kernel’s keyboard driver runs in kernel mode, reads the scan code, and queues a keydown event with a timestamp.' },
      { n: 3, label: 'Browser wakes → event loop', lesson: 'kernel-syscalls', lessonTitle: 'The Kernel’s Door', tag: 'Lesson 13', detail: 'The browser process wakes from its blocking read, decodes the event, and routes it to the focused frame across IPC.' },
      { n: 4, label: 'JS engine runs your listener', lesson: 'compiling-running', lessonTitle: 'From Source to Silicon', tag: 'Lesson 11', detail: 'The event loop calls your keydown handler — as JIT-compiled machine code if it is hot, through bytecode and the interpreter if not.' },
      { n: 5, label: 'Your code updates the DOM', lesson: 'ram-and-addresses', lessonTitle: 'Memory Is a Numbered Array', tag: 'Lesson 8', detail: 'Setting textContent writes new values through pointers into the renderer’s own memory, marks the node dirty and schedules a frame.' },
      { n: 6, label: 'Style → layout → paint → composite', lesson: 'cpu-cycle', lessonTitle: 'Fetch, Decode, Execute', tag: 'Lesson 4', detail: 'The rendering pipeline recomputes styles and boxes, records draw commands, and hands layers to the compositor on the GPU.' },
      { n: 7, label: 'GPU draws → pixels light up', lesson: 'logic-gates', lessonTitle: 'From Transistors to Adders', tag: 'Lesson 3', detail: 'Shaders run per pixel on the GPU, RGB bytes land in the framebuffer, and the display scans them out to the panel.' },
    ],
  };
}

// ---------------------------------------------------------------------------
// lookups + search index

const LESSON_BY_ID = new Map(LESSONS.map((lesson) => [lesson.id, lesson]));

export function getLesson(id) {
  return LESSON_BY_ID.get(id) || null;
}

export function lessonPosition(lesson) {
  for (const mod of MODULES) {
    const i = mod.lessons.indexOf(lesson.id);
    if (i !== -1) {
      return { module: mod, indexInModule: i + 1, countInModule: mod.lessons.length };
    }
  }
  return { module: MODULES[0], indexInModule: 1, countInModule: 1 };
}

export function lessonNumber(lesson) {
  return LESSONS.indexOf(lesson) + 1;
}

const PRACTICE_PAGES = [
  {
    type: 'Playground',
    title: 'CPU Playground',
    context: 'Practice · write, step and run tiny machine-code programs',
    text: 'Write a short assembly program in the CPU simulator, step the fetch–decode–execute cycle, watch registers, the PC, the zero flag and all 256 bytes of memory change. Presets: Count to 10, Double a number, Copy a memory block. Assemble, step or run to HALT.',
    href: '#/playground/cpu',
  },
  {
    type: 'Drill',
    title: 'Machine Intuition Drill',
    context: 'Practice · 8 quick scenarios with model answers',
    text: 'Eight scenario questions on binary, floating point, cache loops, latency ordering, one-byte syscalls, SSD overwrites, thread sharing and JIT compilation. Instant best / acceptable / weak feedback and a model answer for each.',
    href: '#/drill/intuition',
  },
];

function normaliseApostrophes(s) {
  return String(s).replace(/[’‘]/g, "'");
}

function haystack(item) {
  return normaliseApostrophes(`${item.title} ${item.context} ${item.text}`).toLowerCase();
}

/** Build the flat search index once at start-up. */
export function buildSearchIndex() {
  const items = [];
  LESSONS.forEach((lesson) => {
    const pos = lessonPosition(lesson);
    items.push({
      type: 'Lesson',
      title: lesson.title,
      context: `Module ${pos.module.index} · ${pos.module.name} · Lesson ${pos.indexInModule} of ${pos.countInModule}`,
      text: `${lesson.subtitle} ${lesson.learn.join(' ')} ${lesson.takeaways.join(' ')}`,
      href: `#/lesson/${lesson.id}/1`,
    });
    lesson.steps.forEach((step, i) => {
      items.push({
        type: 'Step',
        title: step.title,
        context: `${lesson.title} · Step ${i + 1} of ${lesson.steps.length}`,
        text: `${step.body} ${step.takeaway}`,
        href: `#/lesson/${lesson.id}/${i + 1}`,
      });
    });
  });
  items.push(...PRACTICE_PAGES);
  return items.map((item) => ({
    ...item,
    _hay: haystack(item),
    _title: normaliseApostrophes(item.title).toLowerCase(),
    _ctx: normaliseApostrophes(item.context).toLowerCase(),
  }));
}

const TYPE_ORDER = { Lesson: 0, Step: 1, Playground: 2, Drill: 3 };

/** Rank index items for a query. Every whitespace-separated term must appear. */
export function searchIndex(index, query, limit = 40) {
  const q = normaliseApostrophes(String(query || '').trim().toLowerCase());
  if (!q) return [];
  const terms = q.split(/\s+/).filter(Boolean).slice(0, 6);
  const hits = [];
  index.forEach((item, order) => {
    if (!terms.every((t) => item._hay.includes(t))) return;
    let score = 0;
    if (item._title.includes(q)) score += 12;
    if (item._title === q) score += 6;
    for (const t of terms) {
      if (item._title.includes(t)) score += 5;
      if (item._ctx.includes(t)) score += 2;
    }
    score -= Math.min(3, item.text.length / 400);
    hits.push({ item, score, order });
  });
  hits.sort((a, b) => b.score - a.score || TYPE_ORDER[a.item.type] - TYPE_ORDER[b.item.type] || a.order - b.order);
  return hits.slice(0, limit);
}
