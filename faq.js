/* NoteNinja FAQ: one list used by the Help search page and by Ask Ninja. */
(function (root) {
  const FAQ = [
    { id: 'upload', cat: 'Uploads', q: 'How do I upload notes or a previous paper?', a: 'Open **Upload**, give a title, choose the type (notes, previous paper or tips) and the subject, then pick your file. It is saved as **Pending** until a moderator approves it.', link: '#/upload', k: 'share upload add notes paper file senior post' },
    { id: 'types', cat: 'Uploads', q: 'Which file types and sizes are allowed?', a: 'PDF, DOCX, PPTX, PNG and JPG, up to **10 MB**. Other types such as .exe or .zip are blocked in the browser and again on the server.', link: '#/upload', k: 'file type size limit mb pdf docx pptx png jpg exe zip allowed blocked format' },
    { id: 'pending', cat: 'Uploads', q: 'Why is my upload still pending?', a: 'Every upload is checked by a moderator before juniors can see it. You can follow its status in **My Uploads**: Pending, Verified or Rejected.', link: '#/my', k: 'pending review status verified approved rejected waiting moderator' },
    { id: 'duplicate', cat: 'Uploads', q: 'Can the same file be uploaded twice?', a: 'No. NoteNinja keeps a fingerprint (SHA-256 hash) of every file, so an exact copy of an existing upload is rejected.', link: '#/upload', k: 'duplicate same file twice copy hash' },
    { id: 'find', cat: 'Resources', q: 'How do I find notes for my subject?', a: 'Open **Resources** and type in the search box, or filter by department, semester, subject and type. Sort by **Top rated** to see the most helpful first.', link: '#/notes', k: 'find search filter notes subject semester department resource browse' },
    { id: 'download', cat: 'Resources', q: 'How do I preview or download a resource?', a: 'Open the resource card. PDFs and images preview on the page, and the **Download** button gives you the file. Only verified resources can be opened.', link: '#/notes', k: 'download preview open view pdf' },
    { id: 'rate', cat: 'Resources', q: 'How do ratings and likes work?', a: 'On a resource page you can give 1 to 5 stars with a comment, and like or dislike it. Each student has one rating per resource, which they can change.', link: '#/notes', k: 'rating stars review like dislike comment' },
    { id: 'bookmark', cat: 'Resources', q: 'Can I save a resource for later?', a: 'Yes, tap **Bookmark** on the resource page. Your bookmarks and recently viewed items are in **My Uploads**.', link: '#/my', k: 'bookmark save later favourite history recently viewed' },
    { id: 'report', cat: 'Resources', q: 'How do I report a wrong or copied resource?', a: 'Open it and press **Report**, then say what is wrong. Moderators see every report in the moderator panel and resolve it.', link: '#/notes', k: 'report wrong copied spam bad incorrect' },
    { id: 'import', cat: 'Timetable', q: 'Can I import my timetable from a PDF or photo?', a: 'Yes. On **Timetable**, drop your class timetable PDF or a clear photo. NoteNinja reads the days, period times and subjects, shows a preview you can edit, then builds your week. The file never leaves your device.', link: '#/timetable', k: 'import timetable pdf photo image scan upload ocr read automatic schedule' },
    { id: 'import-fail', cat: 'Timetable', q: 'The timetable import found nothing. What can I do?', a: 'Use the PDF from the college if you have it, or take a straight, well-lit photo of the whole table. The table needs the day names and the period times. If it has period numbers only, NoteNinja asks you for the timings.', link: '#/timetable', k: 'import failed nothing found error could not read timetable' },
    { id: 'clash', cat: 'Timetable', q: 'What happens if two classes overlap?', a: 'NoteNinja rejects it and tells you which class it clashes with. A class must also end after it starts.', link: '#/timetable', k: 'clash overlap conflict same time error' },
    { id: 'remind', cat: 'Reminders', q: 'When do reminders come?', a: '**15 minutes** before every class or lab, and **24 hours** and **1 hour** before each assignment deadline. Each reminder is sent only once.', link: '#/timetable', k: 'reminder notification alert when before class deadline time' },
    { id: 'browser', cat: 'Reminders', q: 'How do I get reminders on my phone or laptop?', a: 'Press **Turn on browser reminders** and allow notifications. Keep NoteNinja open in a tab; reminders also show inside the app.', link: '#/timetable', k: 'browser notification permission phone laptop allow turn on' },
    { id: 'assign', cat: 'Reminders', q: 'How do I track assignments?', a: 'Add the title, subject, due date and time on **Timetable**. Tick it when submitted and its reminders stop. Late ones show as **Overdue** in red.', link: '#/timetable', k: 'assignment deadline due homework overdue submit track' },
    { id: 'community', cat: 'Community', q: 'What are subject communities?', a: 'Every subject has its own room, grouped by department and semester. Join a room to post doubts, tips and images, reply in threads and like helpful posts.', link: '#/community', k: 'community room group subject discussion doubt post forum' },
    { id: 'connect', cat: 'Community', q: 'How do I chat with a senior?', a: 'Find them in **People** and send a connection request. Once they accept, you can chat in **Messages** and share images or PDFs.', link: '#/people', k: 'chat senior message connect people dm friend request' },
    { id: 'moderator', cat: 'Account', q: 'What does a moderator do?', a: 'Moderators approve or reject uploads, resolve reports, pin or remove community posts and talk in a moderator-only chat.', link: '#/moderate', k: 'moderator admin approve role verify' },
    { id: 'signin', cat: 'Account', q: 'How do I sign in?', a: 'Use **Continue with Google** or **Continue with GitHub**. The first time, you fill in your department, year and role (senior or junior).', link: '#/signin', k: 'sign in login account google github register sign up' },
    { id: 'profile', cat: 'Account', q: 'How do I change my name or department?', a: 'Open your name at the top right to edit your profile: name, department, year, GitHub and LinkedIn.', link: '#/profile', k: 'profile edit name department year change github linkedin' },
    { id: 'privacy', cat: 'Account', q: 'Is my data safe?', a: 'Files are stored in private storage and only verified ones can be opened, through short-lived links. Every rule is checked by the database, not only in the browser.', link: '', k: 'privacy safe security data private' },
    { id: 'ninja', cat: 'Ask Ninja', q: 'What can Ask Ninja do?', a: 'Ask study questions, ask "what is my next class?", "what is due this week?", "find DBMS notes" or "make a study plan". It uses your real timetable and the verified resources.', link: '', k: 'ask ninja chatbot assistant ai help bot' },
    { id: 'study', cat: 'Study', q: 'How should I prepare for internal exams (CIA)?', a: 'Start a week early: list the units, pick top-rated notes and the last two previous papers for each subject, revise one unit a day, and solve one full paper with a timer two days before.', link: '#/notes', k: 'exam prepare cia internal study tips revision plan' },
    { id: 'papers', cat: 'Study', q: 'Where can I find previous question papers?', a: 'In **Resources**, set the type filter to **Previous paper** and choose your subject.', link: '#/notes', k: 'previous question paper old exam model paper pyq' },
  ];

  const STOP = new Set('a an the is are am do does how what when where why which who can i my me to of for in on at it and or be with by from this that will your you'.split(' '));
  const words = (s) => (s || '').toLowerCase().replace(/[^a-z0-9&+ ]+/g, ' ').split(/\s+/).filter((w) => w && !STOP.has(w));
  const stem = (w) => w.replace(/(ings?|ed|es|s)$/, '');
  // Score each FAQ by matching words in the question, keywords and answer (with simple stemming and prefixes).
  function search(query, limit = 8) {
    const qw = words(query).map(stem);
    if (!qw.length) return [];
    return FAQ.map((f) => {
      const qWords = words(f.q).map(stem), kWords = words(f.k).map(stem), aWords = words(f.a.replace(/\*\*/g, '')).map(stem);
      let score = 0;
      for (const w of qw) {
        const hit = (list) => list.some((x) => x === w || (w.length >= 3 && (x.startsWith(w) || w.startsWith(x)) && x.length >= 3));
        if (hit(qWords)) score += 3; if (hit(kWords)) score += 2; if (hit(aWords)) score += 1;
      }
      return { ...f, score: score / Math.sqrt(qw.length) };
    }).filter((f) => f.score >= 1.5).sort((a, b) => b.score - a.score).slice(0, limit);
  }
  root.NNFAQ = { FAQ, search, words };
})(window);
