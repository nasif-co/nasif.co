/* Videos --------------------------------------------------------------------
   Two features, both about whether a video is playing. VideoVisibility decides
   that it should be, and VideoBuffering says so when it cannot be yet.

   They talk through the media events themselves rather than to each other, so
   either can be taken out on its own.
-------------------------------------------------------------------------- */

/* Video visibility ----------------------------------------------------------
   Plays videos while they are on screen and pauses them once they leave, so
   nothing is decoding out of sight.

   Autoplay arrives too late to be caught by the observer alone: a video below
   the fold has no data when the observer first looks, so there is nothing yet
   to pause, and the observer says nothing more while it stays away. The play
   event is what catches it.

   It also does the work the autoplay attribute cannot. Barba parses a new page
   with DOMParser, whose document has no browsing context, so a media element
   in it never begins loading and its autoplay is passed over. Calling play()
   here starts the resource selection the attribute never got to, which is why
   videos autoplay after a page transition at all.

   What the viewer does wins. A video paused by hand stays paused however often
   it scrolls past, until it is played by hand again. That is decided by
   listening for play and pause rather than by wrapping the calls, so a play or
   pause button added later needs to know nothing about this file: it calls
   play() or pause() on the video and this follows along.

   Only videos that ought to be playing are started: one carrying the autoplay
   attribute, or one this paused when it went off screen and therefore owes a
   resume. A video the viewer never started is left alone, which is what makes
   this safe for a video with sound.

   Lives for one page.
-------------------------------------------------------------------------- */

/* Any part on screen counts. A margin or a higher threshold would only move
   where the edge falls, and starting a muted video costs little. */
const VIDEO_THRESHOLD = 0;

class VideoVisibility {

    constructor() {
        this.videos = [];
        this.observer = null;

        /* Off screen, as the observer last said. Autoplay can start a video
           well after that, and the observer stays quiet while it is away. */
        this.offScreen = new Set();

        // Paused by hand. Not to be started again until played by hand.
        this.pausedByViewer = new Set();

        // Paused because it left the screen, so it is owed a resume.
        this.pausedWhileAway = new Set();

        /* Pauses asked for here whose event has not arrived yet. Kept apart
           from the set above, which resume() clears the moment a video comes
           back, possibly before the earlier pause event has been seen. */
        this.pausing = new Set();

        this.handleEntries = this.handleEntries.bind(this);
        this.handlePlay = this.handlePlay.bind(this);
        this.handlePause = this.handlePause.bind(this);
    }

    start() {
        this.videos = Array.from(activeContainer().querySelectorAll('video'));
        if (this.videos.length === 0) return;

        this.videos.forEach((video) => {
            video.addEventListener('play', this.handlePlay);
            video.addEventListener('pause', this.handlePause);
        });

        this.observer = new IntersectionObserver(this.handleEntries, {
            threshold: VIDEO_THRESHOLD,
        });

        this.videos.forEach((video) => this.observer.observe(video));
    }

    stop() {
        if (this.observer) {
            this.observer.disconnect();
            this.observer = null;
        }

        // Listeners first, so the pauses below are not mistaken for the viewer's.
        this.videos.forEach((video) => {
            video.removeEventListener('play', this.handlePlay);
            video.removeEventListener('pause', this.handlePause);

            /* Stopped on the way out. Barba keeps the outgoing container in the
               document until the new page has finished arriving, so a video left
               running would go on being heard for the whole transition. */
            if (!video.paused) video.pause();
        });

        this.videos = [];
        this.offScreen.clear();
        this.pausedByViewer.clear();
        this.pausedWhileAway.clear();
        this.pausing.clear();
    }

    // Recorded before acting, so a play() below sees the new answer.
    handleEntries(entries) {
        entries.forEach((entry) => {
            if (entry.isIntersecting) {
                this.offScreen.delete(entry.target);
                this.resume(entry.target);
            } else {
                this.offScreen.add(entry.target);
                this.suspend(entry.target);
            }
        });
    }

    resume(video) {
        if (this.pausedByViewer.has(video)) return;

        // Nothing to resume: this one was never playing to begin with.
        if (!video.autoplay && !this.pausedWhileAway.has(video)) return;

        this.pausedWhileAway.delete(video);

        /* A play cut short by a pause rejects, which fast scrolling makes
           routine, and a blocked autoplay rejects as well. Neither matters. */
        const started = video.play();
        if (started) started.catch(() => {});
    }

    suspend(video) {
        // Already paused, so pause() would fire nothing and settle nothing.
        if (video.paused) return;

        this.pausing.add(video);
        this.pausedWhileAway.add(video);

        video.pause();
    }

    // However it started, it is no longer being held back.
    handlePlay(event) {
        this.pausedByViewer.delete(event.target);

        /* It was already away when the observer looked, with no data yet, so
           suspend() found nothing to pause. This is the next chance to. */
        if (this.offScreen.has(event.target)) this.suspend(event.target);
    }

    handlePause(event) {
        // Ours, from the video going off screen.
        if (this.pausing.delete(event.target)) return;

        // Reaching the end pauses too, and that is nobody's decision.
        if (event.target.ended) return;

        /* Nothing else here pauses a video, so this came from outside: the
           viewer, through whatever control they were given. */
        this.pausedByViewer.add(event.target);
    }
}

/* Buffering indicator -------------------------------------------------------
   Says that a video is on its way, for the videos where that is worth saying.
   Opt in one at a time with data-buffering-active: a decorative video is
   served well enough by its poster sitting there, but for one carrying content
   it matters that the viewer knows there are moving pixels still coming.

   Strictly after the poster. The poster's own wait is image-loading.js's grey
   placeholder, and both land on the same wrapper, so while they overlap it is
   the stylesheet that decides which is seen rather than anything here.

   One condition, asked again whenever something could have changed it: the
   video is wanted, and cannot play yet. Each event below is only a reason to
   ask, never a rule of its own.

     play      wanted from now on, however it was asked for
     pause     not wanted any more, so say nothing about it
     error     never arriving, so stop claiming that it is
     waiting   readiness has fallen away mid-playback
     canplay   readiness has arrived, with or without playback
     playing   frames are moving, so there is nothing left to say

   Wanting cannot be left to the play event alone. The browser fires play for
   an autoplay video only once it has enough data to play, which is exactly the
   moment there is nothing left to indicate — so a video the browser starts by
   itself would never show this at all. The autoplay attribute is a standing
   declaration that the video is wanted, so it counts from the start, and a
   play() from anywhere else is picked up when it happens.

   Nothing here knows about VideoVisibility, even though that is usually what
   does the asking: either can be removed without touching the other.

   Lives for one page.
-------------------------------------------------------------------------- */

// Opt-in, written on the <video>. Means nothing to the build or the browser.
const BUFFERING_ATTRIBUTE = 'data-buffering-active';

// Goes on the wrapper: see mediaWrapper in utils.js for why not the video.
const BUFFERING_CLASS = 'video-buffering';

// HAVE_FUTURE_DATA, the readyState at which playback can actually proceed.
const VIDEO_PLAYABLE_STATE = 3;

class VideoBuffering {

    constructor() {
        this.videos = [];

        // The videos playback has been asked for, by attribute or by play().
        this.wanted = new Set();

        this.handleWanted = this.handleWanted.bind(this);
        this.handleUnwanted = this.handleUnwanted.bind(this);
        this.handleReadiness = this.handleReadiness.bind(this);
    }

    start() {
        this.videos = Array.from(
            activeContainer().querySelectorAll(`video[${BUFFERING_ATTRIBUTE}]`)
        );

        this.videos.forEach((video) => {
            video.addEventListener('play', this.handleWanted);
            video.addEventListener('pause', this.handleUnwanted);
            video.addEventListener('error', this.handleUnwanted);
            video.addEventListener('waiting', this.handleReadiness);
            video.addEventListener('canplay', this.handleReadiness);
            video.addEventListener('playing', this.handleReadiness);

            /* The attribute speaks for itself, and one already running was
               asked for before any of this was listening — which barba makes
               routine, since the play can predate the page being assembled. */
            if (video.autoplay || !video.paused) this.wanted.add(video);

            this.update(video);
        });
    }

    stop() {
        this.videos.forEach((video) => {
            video.removeEventListener('play', this.handleWanted);
            video.removeEventListener('pause', this.handleUnwanted);
            video.removeEventListener('error', this.handleUnwanted);
            video.removeEventListener('waiting', this.handleReadiness);
            video.removeEventListener('canplay', this.handleReadiness);
            video.removeEventListener('playing', this.handleReadiness);

            /* Barba keeps the outgoing container in the document, so one left
               marked would go on indicating for the whole transition. */
            this.mark(video, false);
        });

        this.videos = [];
        this.wanted.clear();
    }

    handleWanted(event) {
        this.wanted.add(event.target);
        this.update(event.target);
    }

    handleUnwanted(event) {
        this.wanted.delete(event.target);
        this.update(event.target);
    }

    // Readiness has moved, in one direction or the other.
    handleReadiness(event) {
        this.update(event.target);
    }

    /* The whole condition, in one place. HAVE_FUTURE_DATA is the line: below it
       the video cannot advance a frame, so a video that is wanted sits still.

       Not called refresh(): Page.refresh() calls that on every feature that has
       one, with no arguments, to mean "the page reflowed, measure again". */
    update(video) {
        const stuck = video.readyState < VIDEO_PLAYABLE_STATE;
        this.mark(video, this.wanted.has(video) && stuck);
    }

    mark(video, indicate) {
        const wrapper = mediaWrapper(video);
        if (!wrapper) return;

        wrapper.classList.toggle(BUFFERING_CLASS, indicate);
    }
}
