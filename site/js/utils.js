/* Utils ---------------------------------------------------------------------
   Small helpers shared by everything else. No state of its own.
-------------------------------------------------------------------------- */

function runEachResize( callbackFunc, runOnLoad = true, fireOnOrientChange = true, delayAfterResize = 200 ) {

	let resizeTimer; //variable que va a guardar el contador del setTimeout;

	if ( document.readyState === "complete" ) { //Si ya todo ha cargado
		if ( runOnLoad ) callbackFunc();
		initRunEachResize();
	} else { //Sino
		window.addEventListener( 'load', function() { //Esperar a que el browser avise que todo cargó
			if ( runOnLoad ) callbackFunc();
			initRunEachResize();
		} );
	}

	function initRunEachResize() {
		window.addEventListener( 'resize', scheduleCallback );

		if ( fireOnOrientChange ) {
			window.addEventListener( 'orientationchange', scheduleCallback );
		}
	}

	function scheduleCallback() {
		clearTimeout( resizeTimer );
		resizeTimer = setTimeout( callbackFunc, delayAfterResize );
	}

}

function runOnceOnLoad( callbackFunc, timeAfterLoad = 0 ){
	if ( document.readyState === "complete" ) { //Si ya todo ha cargado
		if(timeAfterLoad == 0){
			callbackFunc();
		}else{
			setTimeout(callbackFunc, timeAfterLoad);
		}
	} else { //Sino
		window.addEventListener( 'load', function() { //Esperar a que el browser avise que todo cargó
			if(timeAfterLoad == 0){
				callbackFunc();
			}else{
				setTimeout(callbackFunc, timeAfterLoad);
			}
		} );
	}
}

function runASAP( callbackFunc, timeAfterLoad = 0 ) {
	/* Anything other than "loading" means DOMContentLoaded has already been
	   and gone, so listening for it would be listening for ever. */
    if ( document.readyState !== "loading" ) { //Si el usuario ya puede interactuar con la página
		if(timeAfterLoad == 0){
			callbackFunc();
		}else{
			setTimeout(callbackFunc, timeAfterLoad);
		}
	} else { //Sino
		window.addEventListener( 'DOMContentLoaded', function() { //Esperar a que el browser avise que la página ya es interactiva
			if(timeAfterLoad == 0){
				callbackFunc();
			}else{
				setTimeout(callbackFunc, timeAfterLoad);
			}
		} );
	}
}

function runAfterFontsLoad( callbackFunc, timeAfterLoad = 0 ) {

	const everythingLoaded = new Promise( function( resolve ) {
		if ( document.readyState === "complete" ) { //Si ya todo ha cargado
			resolve();
		} else { //Sino
			window.addEventListener( 'load', resolve ); //Esperar a que el browser avise que todo cargó
		}
	} );

	/* The load event does not cover fonts, and the stylesheet asks for
	   display=swap, so without this the fallback face shows first. */
	const fontsLoaded = document.fonts ? document.fonts.ready : Promise.resolve();

	Promise.all( [ everythingLoaded, fontsLoaded ] ).then( function() {
		if(timeAfterLoad == 0){
			callbackFunc();
		}else{
			setTimeout(callbackFunc, timeAfterLoad);
		}
	} );
}

/* Font loading --------------------------------------------------------------
   Says which fonts are still on their way, so the stylesheet can decide what
   to do about it. While a family is loading the document carries
   <family>-font-loading — "material-symbols-rounded-font-loading" for Material
   Symbols Rounded — and it comes off the moment that family lands.

   Worth having for an icon font above all. Its glyphs are ligatures of their
   own names, so before the face arrives the page reads "arrow_right_alt" in
   body type. font-display cannot fix that: block and auto both give up and
   show the fallback after about three seconds, and optional abandons the face
   for the whole page load. Hide those glyphs with visibility or opacity rather
   than display, so nothing moves when they do land.

   Only the families the document itself asks for, through a <link href>. One
   declared in a stylesheet with @font-face is not looked at, since finding it
   would mean reading the stylesheet back out — and anything worth hiding can
   be asked for in the document instead.

   The class comes off on failure too: an unreachable or renamed family ends up
   showing plain text rather than hiding it for ever. */
function watchFontLoad() {
    // No Font Loading API, so nothing can be known. Never hide anything.
    if (!document.fonts) return;

    const root = document.documentElement;

    linkedFontFamilies().forEach((family) => {
        const loadingClass = `${fontSlug(family)}-font-loading`;
        const done = () => root.classList.remove(loadingClass);

        root.classList.add(loadingClass);

        /* Asked for at a nominal size, since it is the face being waited on
           and not any particular type size. */
        document.fonts.load(`1em "${family}"`).then(done, done);
    });
}

/* Every family named by a stylesheet request in the document, spelled as the
   Google Fonts API spells it: one or more family= parameters, each a name
   optionally followed by its axes after a colon. */
function linkedFontFamilies() {
    const families = [];

    document.querySelectorAll('link[href]').forEach((link) => {
        let params;

        try {
            params = new URL(link.href, location.href).searchParams;
        } catch (error) {
            return; // Not a URL this can read, so nothing to ask about.
        }

        params.getAll('family').forEach((value) => {
            // The axes follow a colon, and + has already decoded to a space.
            const family = value.split(':')[0].trim();

            if (family && !families.includes(family)) families.push(family);
        });
    });

    return families;
}

// "Material Symbols Rounded" -> "material-symbols-rounded"
function fontSlug(family) {
    return family.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

/* The container barba is currently showing.

   Both are in the document during a transition: the outgoing one is hidden but
   stays until the new page has finished arriving, so a plain document query
   finds its elements too and a feature would start itself on a page that is on
   its way out. Falls back to the document, which is correct before barba has
   done anything.

   Hidden rather than styled out, so that there is a selector for it. */
function activeContainer() {
    return document.querySelector('[data-barba="container"]:not([hidden])') || document;
}

/* The element whose box is exactly this image or video's, or null if there is
   no such element. Anything standing in for the media itself goes here: the
   grey placeholder while it loads, and the buffering indicator afterwards. A
   <video> is a replaced element and has no ::before of its own, so there has to
   be something else to put one on.

   A parent holding other things as well is not a wrapper, and marking it would
   be wrong twice over: an overlay would cover its siblings, and the
   position:relative that overlay needs would make the parent the containing
   block for any absolutely positioned descendant.

   That second one is not hypothetical. The hero video's parent is the whole
   <section class="project-hero">, which also contains .hero-meta and therefore
   .bullet-track — so marking it moved the project bullet sideways by the width
   of .main-content's padding until the poster finished loading. */
function mediaWrapper(element) {
    const parent = element.parentElement;
    if (!parent || parent.children.length !== 1) return null;

    return parent;
}

/* The same query the CSS uses to split hover styles from touch styles. Kept as
   a list so anything can listen for it changing, like a mouse being plugged
   into a touch device. */
const FINE_POINTER_QUERY = window.matchMedia('(pointer: fine)');

/* True for anything without a fine primary pointer. "Not fine" rather than
   "coarse", because pointer can also be "none" on devices with no pointing
   device at all, and those need the touch behaviour too. */
function isMobile() {
    return !FINE_POINTER_QUERY.matches;
}
