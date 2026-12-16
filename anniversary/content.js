/* =====================================================================
   EVERYTHING YOU NEED TO EDIT LIVES IN THIS FILE.
   Replace the text between the quotes. Keep the quotes and commas.
   Photos and videos: drop the files into the "photos" folder and list
   them in "media". One frame can hold as many as you like, in the order
   you want them shown, for example:
     media: ["photos/beach1.jpg", "photos/beach2.jpg", "photos/beach.mp4"]
   Videos should be .mp4 so they play on every phone.
   ===================================================================== */
window.CONTENT = {
  yourName: "Jolinda",
  partnerName: "Daniel",
  startDate: "2025-12-16", // the day you became a couple, as YEAR-MONTH-DAY. CHANGE THIS to your real date.

  // The two doodle characters. "a" is you, "b" is him. Make them look like the two of you:
  //   face:      a head cut-out with a see-through background, for example "photos/face-her-3.webp", shown instead of the drawn face.
  //              Remove the face line to go back to the drawn face and the hair, glasses and beard options below.
  //   faceY:     where the eye line sits in the cut-out, 0 (top) to 1 (bottom). Keep 0.4599 for the supplied cut-outs.
  //   outfit:    "dress" or "tee", for the stickman body that goes under a face photo
  //   color:     body colour (the colour of the outfit)
  //   hair:      "long", "short", "curly", "bun", "tuft" or "none"
  //   hairColor: any colour, for example "#6b4a3a" brown, "#2b2b2b" black, "#e8c36a" blonde, "#b5532a" ginger
  //   glasses:   true or false
  //   beard:     true or false
  //   bow:       true or false (a little bow on the head)
  //   sprout:    true or false (a little heart growing from the head)
  //   height:    1 is normal, 1.1 is a bit taller, 0.92 a bit shorter
  characters: {
    a: { face: "photos/face-her-3.webp", outfit: "dress", faceY: 0.5435, color: "#ffc2d1", hair: "long", hairColor: "#1d1a22", glasses: false, beard: false, bow: false, sprout: false, height: 1 },
    b: { face: "photos/face-him-3.webp", outfit: "tee", faceY: 0.5435, color: "#bde0fe", hair: "short", hairColor: "#6b4a3a", glasses: true, beard: true, bow: false, sprout: false, height: 1.12 },
  },

  // Background song. It starts when the envelope is opened and pauses while a video plays.
  // file: a song file you put in this folder, for example "music/song.mp3". Leave "" to use YouTube.
  // youtubeId: the part after "v=" in a YouTube link. Used when there is no file.
  // volume: 0 to 100.
  music: { file: "music/postcards.mp3", youtubeId: "DB7jsjt4Uec", volume: 60 },

  // Full-screen photos behind the opening title and the last screen. A video also works: use a .mp4 path.
  // mail: the photo behind the envelope. hero: the photo and title of the title scene, then the last screen.
  mail: { photo: "photos/wa0050.jpg" },
  hero: {
    title: "Happy 1 Year, My Love!",
    opening: "photos/wa0039.jpg",
    ending: "photos/wa0042.jpg",
    endingTitle: "Happy 1 Year, My Love",
    endingSubtitle: "Forever yours",
  },

  // The scrapbook camera: extra photos and videos live here. Tap the camera to open them one by one.
  // Add as many as you like to "media". Leave the list empty to hide this scene.
  scrapbook: {
    title: "Little Moments",
    media: ["photos/wa0034.jpg", "photos/wa0035.jpg", "photos/wa0036.jpg", "photos/wa0037.jpg", "photos/wa0043.jpg", "photos/wa0045.jpg", "photos/wa0046.jpg"],
  },

  // The record player near the end. It plays and pauses the background song.
  // photo is the picture on the player card (any photo you like).
  vinyl: {
    heading: "This song reminds me of you",
    title: "James Blunt - Postcards",
    subtitle: "Our song",
    photo: "photos/wa0047.jpg",
  },

  opening: {
    title: "You got a mail!",
    hint: "Click the wax to open",
    letterLine1: "To my favourite person,",
    letterLine2: "365 days of us.",
  },

  // ---------- How it all started ----------
  // doodle options: heart, star, sun, cup, moon, chat, camera, flower
  // Each chapter is a card he can tap to open and read in full, so write as much as you like.
  // A chapter can also show photos and videos when opened: add  media: ["photos/a.jpg", "photos/b.mp4"]
  story: [
    { title: "How we met", doodle: "star", media: ["photos/wa0030.jpg", "photos/wa0031.jpg"], text: "We met at homecell, and little did I know that by the second time I saw you, I would already be falling in love with you." },
    { title: "First photos together", doodle: "camera", media: ["photos/wa0032.jpg", "photos/wa0033.jpg"], text: "13 December 2025\n\nOur first wedding together, our first photos and one of my favourite memories. We hadn’t known each other long, but I already loved you so deeply. Watching you be there for your friend, then ending the day watching a movie with your parents, made it all so special." },
    { title: "Our first conversation", doodle: "chat", text: "From homecell to bonding over sushi and animals, and you somehow thinking I wasn’t a white girl. I’ll never forget how naturally we connected. Then came our first date: Panarottis and Spur, on the day the Bokke played. Even then, you made sure I wouldn’t miss the Springboks game. Little things like that made you special to me from the very beginning." },
    { title: "Our first impressions", doodle: "sun", text: "I remember how you recalled the little things I’d shared at homecell. I immediately noticed how attentively you listened and how you made me feel seen and heard. Your first impression of me was how deeply I loved people. It’s beautiful that those were the very first things we noticed and appreciated about each other." },
    { title: "How we started talking", doodle: "moon", text: "I remember how quickly you became the person I wanted to tell everything to. Those late nights while I audited books, you staying up with me until 1 am, encouraging me and bringing me butterscotch latte just to make my nights a little easier. I remember feeling so cared for, so excited to hear from you, and never wanting our conversations to end. We spoke all day, every day, and somehow, I still couldn’t get enough of you. I still can’t." },
    { title: "Our first date", doodle: "cup", text: "Our first date at Panarottis, which eventually turned into Spur because we couldn’t hear the Bokke game. I’ll never forget how you suggested we move during halftime just so I wouldn’t miss it. Between our deep conversations, sharing things we hadn’t necessarily shared with anyone else, and your very serious concern about whether I had 10 or 11 toes, I remember feeling so comfortable with you. I went home that evening knowing there was something about you I didn’t want to stop discovering." },
    { title: "Our first kiss", doodle: "heart", text: "I’ll always remember our little car dates, sharing McDonald’s at the park and finding excuses to spend a little longer together. I remember looking into your eyes and asking, “What’s with those eyes?” You smiled and said, “These are my in love eyes.” And that night, we shared our first kiss. I remember the butterflies, the warmth and how close I felt to you. It felt like all the little moments that had brought us together had led to that one. I didn’t know all the beautiful things still waiting for us, but I knew I wanted to keep discovering life with you. And one year later, I still feel that same excitement when I look at you. I look at you with in love eyes." },
    { title: "When we became official", doodle: "flower", text: "16 December 2025\n\nOur little picnic, sushi, and an unexpected rainstorm that had us eating in the car instead. On the way home, you looked at me and said, “I want to ask you something, but I don’t have flowers.” I remember laughing and asking why you needed flowers to ask me anything. And then, just like you, you got straight to the point: “Will you be my girlfriend?” And I said yes. No grand gestures, no elaborate plans, just you, me and the beginning of us. I wouldn’t change a single thing about how you asked me. And here we are, exactly one year later. One year of choosing each other, growing together and making memories I wish I could bottle up forever. My favourite yes, and my favourite year of us." },
    { title: "When I realised I loved you", doodle: "heart", text: "I remember the day you called me, prayed for me and over me, and then told me you loved me. And when I said it back, it felt as though my heart had been waiting for that exact moment. There was no hesitation, no fear, no need to think twice. I just wanted you to know that I loved you too. Even though we hadn’t known each other for very long, loving you felt familiar, like something my heart had already made room for. And ever since, that love has only grown deeper, in ways I didn’t even know were possible." },
  ],
  beginningMessage: "I often think about how beautifully God brought our paths together. What started with a conversation at homecell became late night phone calls, little dates, shared prayers, countless memories and, eventually, a love I never could have planned for. Looking back, it’s the smallest moments that mean the most to me. I didn’t know that December 2025 would become the beginning of something so precious. But if I could go back and live it all again, I’d choose every conversation, every first, every butterfly and every moment with you. I’m so grateful that out of all the people in this world, I got to find you. And I’m even more excited about everything God still has ahead for us.",
  storyBubbles: [["b", "hi."], ["a", "hi :)"], ["b", "so… coffee?"], ["a", "thought you'd never ask"]],

  // ---------- Big lines between sections ----------
  // One for each gap, in order: after the story, after the timeline, after the memories, after wrapped.
  // Each can also show photos and videos: add  media: ["photos/a.jpg", "photos/b.mp4"]  and an optional caption.
  // Use { quote: "" } to leave a gap empty.
  interludes: [
    { quote: "And that was only the beginning." },
    { quote: "365 days, and I would not trade a single one." },
    { quote: "Now for the numbers." },
    { quote: "One more thing, in my own words." },
  ],

  // ---------- Our 365 days together ----------
  // The photos are in the order they were sent, which may not be the order they happened.
  // Set each date (for example "March 2026") and change any caption.
  timeline: [
    { date: "13 December 2025", caption: "First photos together", media: ["photos/wa0032.jpg", "photos/wa0033.jpg"] },
    { date: "6 June 2026", caption: "A sunny afternoon", media: ["photos/wa0034.jpg", "photos/wa0037.jpg"] },
    { date: "16 June 2026", caption: "Out in the fresh air", media: ["photos/wa0035.jpg"] },
    { date: "28 June 2026", caption: "Mountains and big skies", media: ["photos/wa0036.jpg"] },
    { date: "9 January 2026", caption: "Sunset with the dog", media: ["photos/wa0038.jpg"] },
    { date: "14 March 2026", caption: "A night out", media: ["photos/wa0039.jpg"] },
    { date: "Add the month", caption: "Matching reds", media: ["photos/wa0041.jpg"] },
    { date: "1–2 October 2026", caption: "Green jumper days", media: ["photos/wa0042.jpg", "photos/wa0045.jpg"] },
    { date: "Add the month", caption: "Silly us", media: ["photos/wa0043.jpg", "photos/wa0046.jpg"] },
    { date: "3 October 2026", caption: "All dressed up", media: ["photos/wa0044.jpg"] },
    { date: "29 June – 3 July 2026", caption: "By the sea", media: ["photos/wa0047.jpg", "photos/wa0049.jpg", "photos/wa0050.jpg"] },
    { date: "Add the month", caption: "Bowling night", media: ["photos/wa0051.jpg"] },
  ],

  // ---------- If I could relive it all ----------
  // Titles and photos are matched from what the pictures show. Add the date and your own words.
  relive: [
    {
      title: "Sunset with the dog",
      date: "Date of the memory",
      what: "What happened that day.",
      special: "Why it was special.",
      relive: "Why you would relive it.",
      media: ["photos/wa0038.jpg"],
      doodle: "sun",
    },
    {
      title: "A day by the sea",
      date: "Date of the memory",
      what: "What happened that day.",
      special: "Why it was special.",
      relive: "Why you would relive it.",
      media: ["photos/wa0049.jpg", "photos/wa0050.jpg"],
      doodle: "moon",
    },
    {
      title: "Bowling night",
      date: "Date of the memory",
      what: "What happened that day.",
      special: "Why it was special.",
      relive: "Why you would relive it.",
      media: ["photos/wa0051.jpg"],
      doodle: "star",
    },
  ],

  // ---------- Our relationship wrapped ----------
  // Total days and months are counted automatically from startDate.
  // Before the anniversary they show the full first year (365 days, 12 months); after it they keep counting.
  wrapped: {
    favouriteDate: { answer: "Your favourite date", note: "A line about why." },
    funniestMemory: { answer: "Your funniest memory", note: "A line about why you still laugh." },
    nickname: { answer: "Your nickname", note: "Said roughly a million times." },
    song: { answer: "Song title", note: "by Artist" },
    conversation: { answer: "Your most memorable conversation", note: "A line about what it meant." },
    adventure: { answer: "Your best adventure", note: "A line about it." },
    achievement: { answer: "Your biggest achievement as a couple", note: "A line about it." },
    unforgettable: { answer: "Your most unforgettable moment", note: "A line about it." },
  },

  // ---------- Final love letter ----------
  letter: {
    // photo for the taped polaroid beside the letter (a photo or a video)
    photo: "photos/wa0051.jpg",
    greeting: "My love,",
    parts: [
      { heading: "Thank you for our first year", text: "Thank him for the year, and tell him what this year has meant to you." },
      { heading: "What loving you has taught me", text: "What you have learned from loving him, and what you appreciate most about him." },
      { heading: "What comes next", text: "What you look forward to, and why you would choose him again." },
    ],
    finalMessage: "I love you. Today, tomorrow, and every day after.",
    signOff: "Forever yours,",
    hugBubbles: [["a", "i love you"], ["b", "i love you more"]],
  },
};
