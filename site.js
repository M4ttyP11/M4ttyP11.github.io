/* Shared behaviour for every page: theme toggle, mobile nav, footer year,
   scroll reveal, and the nav background that appears once you scroll.
   The theme itself is set by a small inline script in each <head> so the
   page never paints in the wrong colours first. */

(function () {
  var yearEl = document.getElementById('year');
  if (yearEl) yearEl.textContent = new Date().getFullYear();

  /* -----------------------------------------------------------------------
     Theme switch

     The new theme arrives as a circle growing out of the button, done with
     the View Transitions API: the page is snapshotted either side of the
     flip and the incoming snapshot is clipped to an expanding circle. The
     radius is the distance from the button to the furthest corner, so the
     wipe finishes exactly as it clears the screen. 820ms: slow enough to
     watch cross the page, short enough not to hold up a second click.

     Without that API, or with reduced motion asked for, the flip is plain
     and `.theme-anim` cross-fades the colours instead. Either way the same
     `apply` runs, so the stored value never depends on the animation.
     --------------------------------------------------------------------- */
  var toggle = document.getElementById('themeToggle');
  if (toggle) {
    toggle.addEventListener('click', function () {
      var next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      var slow = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      function apply() {
        document.documentElement.dataset.theme = next;
        try { localStorage.setItem('theme', next); } catch (err) { /* private mode */ }
      }

      if (slow || typeof document.startViewTransition !== 'function') {
        var root = document.documentElement;
        if (!slow) {
          root.classList.add('theme-anim');
          clearTimeout(toggle._themeAnim);
          toggle._themeAnim = setTimeout(function () {
            root.classList.remove('theme-anim');
          }, 760);
        }
        apply();
        return;
      }

      var box = toggle.getBoundingClientRect();
      var x = box.left + box.width / 2;
      var y = box.top + box.height / 2;
      var reach = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y)
      );

      document.startViewTransition(apply).ready.then(function () {
        document.documentElement.animate(
          {
            clipPath: [
              'circle(0px at ' + x + 'px ' + y + 'px)',
              'circle(' + reach + 'px at ' + x + 'px ' + y + 'px)'
            ]
          },
          {
            duration: 820,
            easing: 'cubic-bezier(.16, 1, .3, 1)',
            pseudoElement: '::view-transition-new(root)'
          }
        );
      });
    });
  }

  var nav = document.querySelector('.nav');
  var navToggle = document.getElementById('navToggle');
  var navLinks = document.getElementById('navLinks');

  function setNav(open) {
    nav.dataset.open = open ? 'true' : 'false';
    navToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    navToggle.setAttribute('aria-label', open ? 'Close menu' : 'Menu');
  }

  if (nav && navToggle && navLinks) {
    setNav(false);

    navToggle.addEventListener('click', function () {
      setNav(nav.dataset.open !== 'true');
    });

    // Anchor links jump within the same page, so the panel has to close itself.
    navLinks.addEventListener('click', function (e) {
      if (e.target.closest('a')) setNav(false);
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && nav.dataset.open === 'true') {
        setNav(false);
        navToggle.focus();
      }
    });

    // A tap anywhere off the bar and its panel puts the panel away, the way
    // any menu does. Pointerdown rather than click, so it is already closing
    // as the finger lands rather than after it lifts.
    document.addEventListener('pointerdown', function (e) {
      if (nav.dataset.open === 'true' && !nav.contains(e.target)) setNav(false);
    });

    // Leaving the mobile breakpoint with the panel open would strand the state.
    window.matchMedia('(min-width: 721px)').addEventListener('change', function (e) {
      if (e.matches) setNav(false);
    });

    window.addEventListener('scroll', function () {
      nav.classList.toggle('scrolled', window.scrollY > 24);
    }, { passive: true });
  }

  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var items = document.querySelectorAll('.reveal');

  if (reduce || !('IntersectionObserver' in window)) {
    items.forEach(function (el) { el.classList.add('in'); });
  } else {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -40px 0px' });
    items.forEach(function (el) { io.observe(el); });
  }

  /* ---------------------------------------------------------------------
     Pointer light on card surfaces

     Writes --mx/--my on whichever card the pointer is over, which is where
     the radial highlight in the TACTILE SURFACES block puts its centre. One
     delegated listener rather than one per card, coalesced into a frame so
     a move never costs more than a style write. Skipped for touch and for
     reduced motion, where the CSS default of dead centre applies.
     --------------------------------------------------------------------- */
  var fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (fine && !reduce) {
    var litCard = null, litX = 0, litY = 0, litQueued = false;

    function paintLight() {
      litQueued = false;
      if (!litCard) return;
      var r = litCard.getBoundingClientRect();
      litCard.style.setProperty('--mx', (litX - r.left).toFixed(1) + 'px');
      litCard.style.setProperty('--my', (litY - r.top).toFixed(1) + 'px');
    }

    document.addEventListener('pointermove', function (e) {
      var card = e.target.closest
        ? e.target.closest('.card, .paper, .placement, .proj-next-card')
        : null;
      if (card !== litCard && litCard) {
        litCard.style.removeProperty('--mx');
        litCard.style.removeProperty('--my');
      }
      litCard = card;
      if (!card) return;
      litX = e.clientX; litY = e.clientY;
      if (!litQueued) { litQueued = true; requestAnimationFrame(paintLight); }
    }, { passive: true });
  }

  /* ---------------------------------------------------------------------
     Copy email

     A mailto link opens nothing useful for someone on webmail, so the
     address can also be copied. The button ships hidden and is only shown
     where the clipboard API exists, so no one sees a button that fails.
     The tick holds for 1.6s, and the status span tells a screen reader.
     --------------------------------------------------------------------- */
  if (navigator.clipboard && window.isSecureContext) {
    document.querySelectorAll('.copy-email').forEach(function (btn) {
      var status = btn.querySelector('.copy-status');
      var timer = null;
      btn.hidden = false;
      function done() {
        btn.classList.add('copied');
        status.textContent = 'Email address copied';
        clearTimeout(timer);
        timer = setTimeout(function () {
          btn.classList.remove('copied');
          status.textContent = '';
        }, 1600);
      }
      /* The async API can still refuse, for a document without focus or a
         permission policy that says no, and then the button did nothing at
         all. The old selection copy is the fallback, and if that fails too
         the reader is told rather than left guessing. */
      function fallback() {
        var ta = document.createElement('textarea');
        ta.value = btn.dataset.copy;
        ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none';
        document.body.appendChild(ta);
        ta.select();
        var ok = false;
        try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
        ta.remove();
        btn.focus({ preventScroll: true });
        if (ok) done();
        else status.textContent = 'Copy failed. The address is ' + btn.dataset.copy;
      }
      btn.addEventListener('click', function () {
        navigator.clipboard.writeText(btn.dataset.copy).then(done, fallback);
      });
    });
  }

  /* ---------------------------------------------------------------------
     Border beam

     Fills each .beam ring with the segments that make up the light: 22 of
     them, 5px apart, fading to nothing along the tail. See the note on
     .beam in style.css for why it is a train and not one gradient.
     --------------------------------------------------------------------- */
  if (!reduce) {
    var BEAM_N = 22, BEAM_STEP = 5;
    document.querySelectorAll('.beam').forEach(function (beam) {
      for (var i = 0; i < BEAM_N; i++) {
        var seg = document.createElement('i');
        seg.style.setProperty('--lag', (i * BEAM_STEP) + 'px');
        seg.style.opacity = Math.pow(1 - i / BEAM_N, 1.6).toFixed(3);
        beam.appendChild(seg);
      }
    });
  }

  // Removes the curtain from the layout once every intro animation has settled.
  if (document.documentElement.dataset.loading === 'true') {
    setTimeout(function () {
      delete document.documentElement.dataset.loading;
    }, 2200);
  }

  /* ---------------------------------------------------------------------
     Carousels

     Markup is a plain stack of <figure> slides, which is what a visitor
     without JS sees. Here we collapse the stack into one frame and build the
     arrows, dots and counter. A slide whose image fails to load drops out,
     so the placeholder slots on the thinner pages cost nothing until the
     real images land.
     --------------------------------------------------------------------- */

  var ICON = {
    prev: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
    next: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg>',
    expand: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>',
    close: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>',
    zoomIn: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5M11 8v6M8 11h6"/></svg>',
    zoomOut: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5M8 11h6"/></svg>'
  };

  function initCarousel(root) {
    if (root.dataset.carouselReady) return;
    root.dataset.carouselReady = '1';

    var frame = root.querySelector('.carousel-frame');
    if (!frame) return;

    var index = 0;
    var turnTimer = null;
    var TURN_MS = 580;

    /* The frame takes the arrow keys, so it has to be reachable by tab and
       announce itself as one region rather than a bare div. */
    frame.tabIndex = 0;
    frame.setAttribute('role', 'group');
    frame.setAttribute('aria-roledescription', 'carousel');
    frame.setAttribute('aria-label', 'Project images');

    /* The slides move onto one track. Sliding a single element is what makes
       the images travel past each other: the outgoing one leaves the frame on
       one side while the next arrives from the other, rather than the two
       swapping in place. */
    var track = document.createElement('div');
    track.className = 'carousel-track';
    Array.prototype.forEach.call(root.querySelectorAll('.carousel-slide'), function (s) {
      track.appendChild(s);
    });
    frame.insertBefore(track, frame.firstChild);

    var count = document.createElement('span');
    count.className = 'carousel-count';

    var prev = document.createElement('button');
    prev.type = 'button';
    prev.className = 'carousel-arrow prev';
    prev.setAttribute('aria-label', 'Previous image');
    prev.innerHTML = ICON.prev;

    var next = document.createElement('button');
    next.type = 'button';
    next.className = 'carousel-arrow next';
    next.setAttribute('aria-label', 'Next image');
    next.innerHTML = ICON.next;

    // Opens the slide on show in the lightbox. A visible control as well as
    // a click on the photo, since nothing else says the photo is clickable.
    var expand = document.createElement('button');
    expand.type = 'button';
    expand.className = 'carousel-expand';
    expand.setAttribute('aria-label', 'View image full size');
    expand.setAttribute('aria-haspopup', 'dialog');
    expand.innerHTML = ICON.expand;

    frame.appendChild(count);
    frame.appendChild(expand);
    frame.appendChild(prev);
    frame.appendChild(next);

    var foot = document.createElement('div');
    foot.className = 'carousel-foot';
    var caption = document.createElement('p');
    caption.className = 'carousel-caption';
    caption.setAttribute('aria-live', 'polite');
    var dots = document.createElement('div');
    dots.className = 'carousel-dots';
    foot.appendChild(caption);
    foot.appendChild(dots);
    root.appendChild(foot);

    function slides() { return Array.prototype.slice.call(track.querySelectorAll('.carousel-slide')); }
    function photo(slide) { return slide.querySelector('.carousel-photo'); }

    /* Marks the real photograph so the styling and the measuring can tell it
       apart from anything else that ends up in a slide, and kills the native
       image drag, which otherwise fights the swipe handler. */
    function dressSlide(slide) {
      var img = slide.querySelector('img');
      if (!img || slide.dataset.dressed) return;
      slide.dataset.dressed = '1';
      img.classList.add('carousel-photo');
      img.setAttribute('draggable', 'false');
    }

    /* The frame ratio is fixed so the page does not jump on every slide, but a
       hard-coded 16/10 is a guess. Taking the narrowest ratio in this
       particular carousel means the tallest image fits with no bars at all and
       every other one only bars on the sides. Clamped, because one very tall
       or very wide photograph should not dictate an awkward frame. */
    var MIN_RATIO = 4 / 3;
    var MAX_RATIO = 16 / 9;

    function fitFrame() {
      var ratios = slides().map(function (s) {
        var img = photo(s) || s.querySelector('img');
        return img && img.naturalWidth ? img.naturalWidth / img.naturalHeight : 0;
      }).filter(Boolean);
      if (!ratios.length) return;
      var r = Math.min.apply(null, ratios);
      frame.style.aspectRatio = Math.min(MAX_RATIO, Math.max(MIN_RATIO, r)).toFixed(4);
    }

    // offset is a live drag in pixels, on top of whichever slide is current.
    function place(offset) {
      track.style.transform = 'translate3d(calc(' + (index * -100) + '% + ' + (offset || 0) + 'px), 0, 0)';
    }

    function show(i) {
      var list = slides();
      if (!list.length) return;

      /* The track has ends rather than wrapping. Sliding from the last image
         back to the first would otherwise rewind the whole strip past every
         slide in between, which reads as a glitch rather than a step. */
      var target = Math.min(Math.max(i, 0), list.length - 1);
      var changed = target !== index;
      index = target;

      if (changed) {
        root.classList.add('is-turning');
        clearTimeout(turnTimer);
        turnTimer = setTimeout(function () { root.classList.remove('is-turning'); }, TURN_MS);
      }

      place(0);

      list.forEach(function (s, n) {
        if (n === index) s.setAttribute('data-active', '');
        else s.removeAttribute('data-active');
        s.setAttribute('aria-hidden', n === index ? 'false' : 'true');
      });

      prev.disabled = index === 0;
      next.disabled = index === list.length - 1;

      var cap = list[index].querySelector('figcaption');
      var text = cap ? cap.textContent.trim() : '';
      if (changed) setTimeout(function () { caption.textContent = text; }, 220);
      else caption.textContent = text;

      count.textContent = (index + 1) + ' / ' + list.length;
      Array.prototype.forEach.call(dots.children, function (d, n) {
        d.setAttribute('aria-current', n === index ? 'true' : 'false');
      });
    }

    // Called at startup and again whenever a slide drops out.
    function sync() {
      var list = slides();
      root.classList.toggle('is-empty', list.length === 0);
      root.classList.toggle('is-single', list.length === 1);
      list.forEach(dressSlide);

      dots.innerHTML = '';
      if (list.length > 1) {
        list.forEach(function (s, n) {
          var d = document.createElement('button');
          d.type = 'button';
          d.className = 'carousel-dot';
          d.setAttribute('aria-label', 'Image ' + (n + 1));
          d.addEventListener('click', function () { show(n); });
          dots.appendChild(d);
        });
      }
      index = Math.min(index, Math.max(list.length - 1, 0));
      show(index);
    }

    /* An image that fails takes its slide with it, which is what the inline
       onerror does. error does not bubble, so the only way to hear about it
       here is a capture listener, and capture runs BEFORE the target's own
       handler: re-counting inline would count the slide that is about to go.
       Hence the deferral, which lets the removal happen first. */
    root.addEventListener('error', function () { setTimeout(sync, 0); }, true);
    slides().forEach(function (s) {
      var img = s.querySelector('img');
      if (img && img.complete && img.naturalWidth === 0) s.remove();
    });

    prev.addEventListener('click', function () { show(index - 1); });
    next.addEventListener('click', function () { show(index + 1); });

    frame.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft') { e.preventDefault(); show(index - 1); }
      if (e.key === 'ArrowRight') { e.preventDefault(); show(index + 1); }
      // Enter on the frame itself, not on a button inside it, opens the photo.
      if ((e.key === 'Enter' || e.key === ' ') && e.target === frame) {
        e.preventDefault();
        openCurrent(frame);
      }
    });

    function openCurrent(from) {
      var list = slides();
      if (!list.length) return;
      openLightbox(list.map(function (s) {
        var img = photo(s) || s.querySelector('img');
        var cap = s.querySelector('figcaption');
        return { img: img, caption: cap ? cap.textContent.trim() : '' };
      }), index, from, function (i) {
        // The lightbox hands back where the reader got to, so the carousel is
        // on that slide when it closes and the image can fly home to it. No
        // slide animation: the strip is under the overlay and has to be in
        // place before the return is measured.
        root.classList.add('is-dragging');
        show(i);
        void track.offsetWidth;
        root.classList.remove('is-dragging');
      });
    }

    expand.addEventListener('click', function () { openCurrent(expand); });

    /* Drag. The track follows the pointer rather than waiting for release, so
       the gesture feels attached to the image. Pointer events cover touch and
       mouse in one path.

       Two guards. The axis is decided once, on the first few pixels of the
       gesture, and a vertical one is handed back to the page so a scroll that
       starts on the image still scrolls. And a drag past either end is damped
       instead of blocked, which shows the edge is there without the track
       tearing away from the frame. */
    var startX = 0, startY = 0, tracking = false, axis = '', dragged = false;
    var DECIDE_PX = 8;
    var COMMIT_PX = 50;
    var EDGE_DAMP = 0.32;

    frame.addEventListener('pointerdown', function (e) {
      dragged = false;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (slides().length < 2) return;
      tracking = true; axis = '';
      startX = e.clientX; startY = e.clientY;
    });

    frame.addEventListener('pointermove', function (e) {
      if (!tracking) return;
      var dx = e.clientX - startX;
      var dy = e.clientY - startY;

      if (!axis) {
        if (Math.abs(dx) < DECIDE_PX && Math.abs(dy) < DECIDE_PX) return;
        axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
        if (axis === 'x') {
          root.classList.add('is-dragging');
          frame.setPointerCapture(e.pointerId);
        } else {
          tracking = false;   // vertical, so it belongs to the page
          return;
        }
      }

      var last = slides().length - 1;
      if ((index === 0 && dx > 0) || (index === last && dx < 0)) dx *= EDGE_DAMP;
      place(dx);
    });

    function release(e) {
      if (!tracking) return;
      var wasX = axis === 'x';
      tracking = false; axis = '';
      root.classList.remove('is-dragging');
      if (!wasX) return;
      dragged = true;

      var dx = e.clientX - startX;
      if (Math.abs(dx) > COMMIT_PX) show(index + (dx < 0 ? 1 : -1));
      else place(0);   // did not travel far enough, so snap back
    }

    frame.addEventListener('pointerup', release);
    frame.addEventListener('pointercancel', release);

    /* A drag that ended on the image would otherwise fire a click on whatever
       is underneath when the pointer comes up, which now means opening the
       lightbox at the end of every swipe. The check used to be on
       .is-dragging, but release() has already taken that off by the time the
       click arrives, so it never caught anything. A flag set in release and
       cleared on the next press is what survives to the click. */
    frame.addEventListener('click', function (e) {
      if (dragged) { dragged = false; e.preventDefault(); e.stopPropagation(); }
    }, true);

    // A plain click or tap on the photo on show opens it.
    frame.addEventListener('click', function (e) {
      var img = e.target.closest && e.target.closest('.carousel-photo');
      if (img && img.closest('.carousel-slide[data-active]')) openCurrent(frame);
    });

    root.classList.add('is-ready');
    sync();

    fitFrame();
    slides().forEach(function (s) {
      var img = photo(s) || s.querySelector('img');
      if (img && !img.complete) img.addEventListener('load', fitFrame, { once: true });
    });
  }

  function initCarousels(scope) {
    (scope || document).querySelectorAll('[data-carousel]').forEach(initCarousel);
  }

  initCarousels(document);

  /* ---------------------------------------------------------------------
     Lift error against pitching moment, on the GDP page

     The figure carries its own data as JSON, one row per hung-load case:
     [set, hang point, lean, side, added mass, pitch N·m, lift error N].
     The static plot image inside the figure is what a visitor without JS
     sees, and is dropped once the SVG is built. The SVG is drawn at the
     width it actually has, and redrawn when that changes, so the axis text
     stays a readable size on a phone instead of scaling down with it.
     --------------------------------------------------------------------- */
  var SVGNS = 'http://www.w3.org/2000/svg';

  function svgEl(name, attrs, parent) {
    var el = document.createElementNS(SVGNS, name);
    for (var k in attrs) el.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(el);
    return el;
  }

  // Forward of the balance centre, near it, or behind it.
  function hangGroup(h) {
    if (h === 'Front' || h === 'H1') return 'front';
    if (h === 'Rear' || h === 'H5') return 'rear';
    return 'centre';
  }

  var SIDE = { U: 'upright', L: 'left', R: 'right' };

  function minus(v, dp) {
    return (v < 0 ? '−' : '') + Math.abs(v).toFixed(dp);
  }

  function initLiftPitch(fig) {
    var src = fig.querySelector('.chart-data');
    var rows;
    try { rows = JSON.parse(src.textContent); } catch (err) { return; }
    if (!rows || !rows.length) return;

    // Least-squares fit of lift error on pitch moment, over every case.
    var n = rows.length, sx = 0, sy = 0, sxx = 0, sxy = 0;
    rows.forEach(function (r) { sx += r[5]; sy += r[6]; sxx += r[5] * r[5]; sxy += r[5] * r[6]; });
    var slope = (n * sxy - sx * sy) / (n * sxx - sx * sx);
    var icept = (sy - slope * sx) / n;

    var plot = document.createElement('div');
    plot.className = 'chart-plot';
    var tip = document.createElement('div');
    tip.className = 'chart-tip';
    tip.setAttribute('aria-hidden', 'true');

    var legend = document.createElement('ul');
    legend.className = 'chart-legend';
    legend.innerHTML =
      '<li class="is-front"><i></i>Hung forward of the balance centre</li>' +
      '<li class="is-centre"><i></i>Hung near it</li>' +
      '<li class="is-rear"><i></i>Hung behind it</li>';

    var fallback = fig.querySelector('img');
    if (fallback) fallback.remove();
    fig.insertBefore(plot, fig.querySelector('figcaption'));
    plot.insertAdjacentElement('afterend', legend);

    var X = [-16, 24], Y = [-1.4, 1.0];
    var lastW = 0;

    function draw() {
      var W = Math.max(300, plot.clientWidth - 32);
      if (Math.abs(W - lastW) < 2) return;
      lastW = W;
      var H = Math.round(Math.min(420, Math.max(280, W * 0.58)));
      var narrow = W < 480;
      var m = { l: narrow ? 56 : 62, r: 10, t: 12, b: 44 };

      function px(v) { return m.l + (v - X[0]) / (X[1] - X[0]) * (W - m.l - m.r); }
      function py(v) { return m.t + (Y[1] - v) / (Y[1] - Y[0]) * (H - m.t - m.b); }

      plot.innerHTML = '';
      var svg = svgEl('svg', {
        viewBox: '0 0 ' + W + ' ' + H, width: W, height: H,
        role: 'group',
        'aria-label': 'Scatter plot of lift error against pitching moment, ' + n +
          ' cases. Fitted slope ' + minus(slope, 3) + ' newtons per newton metre.'
      }, plot);

      var grid = svgEl('g', { 'class': 'chart-grid' }, svg);
      var axis = svgEl('g', { 'class': 'chart-axis', 'aria-hidden': 'true' }, svg);
      var xs = narrow ? [-16, -8, 0, 8, 16, 24] : [-16, -12, -8, -4, 0, 4, 8, 12, 16, 20, 24];
      xs.forEach(function (v) {
        svgEl('line', { x1: px(v), x2: px(v), y1: m.t, y2: H - m.b }, grid);
        svgEl('text', { x: px(v), y: H - m.b + 16, 'text-anchor': 'middle' }, axis).textContent = minus(v, 0);
      });
      [-1.2, -0.8, -0.4, 0, 0.4, 0.8].forEach(function (v) {
        svgEl('line', { x1: m.l, x2: W - m.r, y1: py(v), y2: py(v) }, grid);
        svgEl('text', { x: m.l - 8, y: py(v) + 4, 'text-anchor': 'end' }, axis).textContent = minus(v, 1);
      });
      svgEl('line', { 'class': 'chart-zero', x1: m.l, x2: W - m.r, y1: py(0), y2: py(0) }, svg);
      svgEl('line', { 'class': 'chart-zero', x1: px(0), x2: px(0), y1: m.t, y2: H - m.b }, svg);

      svgEl('text', { 'class': 'chart-title', x: m.l + (W - m.l - m.r) / 2, y: H - 6, 'text-anchor': 'middle', 'aria-hidden': 'true' }, svg)
        .textContent = 'Pitching moment read (N·m)';
      svgEl('text', { 'class': 'chart-title', x: 0, y: 0, 'text-anchor': 'middle', 'aria-hidden': 'true',
        transform: 'translate(12 ' + (m.t + (H - m.t - m.b) / 2) + ') rotate(-90)' }, svg)
        .textContent = 'Lift error, read minus true (N)';

      svgEl('line', { 'class': 'chart-fit', x1: px(X[0]), y1: py(icept + slope * X[0]), x2: px(X[1]), y2: py(icept + slope * X[1]) }, svg);
      // Labelled in the empty lower-left corner, with a short sample of the
      // dashed line, so the label never sits on top of the points.
      var ly = py(-1.15);
      svgEl('line', { 'class': 'chart-fit', x1: px(-15.5), x2: px(-15.5) + 22, y1: ly - 4, y2: ly - 4 }, svg);
      svgEl('text', { 'class': 'chart-fit-label', x: px(-15.5) + 30, y: ly, 'aria-hidden': 'true' }, svg)
        .textContent = 'Fit: ' + minus(slope, 3) + ' N per N·m';

      var pts = svgEl('g', {}, svg);
      rows.forEach(function (r) {
        var side = SIDE[r[3]] || r[3];
        var lean = r[2] ? r[2] + '° ' + side : side;
        var g = svgEl('g', {
          'class': 'chart-pt is-' + hangGroup(r[1]),
          tabindex: '0',
          role: 'img',
          'aria-label': 'Set ' + r[0] + ', hang point ' + r[1] + ', ' + lean + ', ' + r[4] + ' kilograms. Pitch ' +
            minus(r[5], 2) + ' newton metres, lift error ' + minus(r[6], 3) + ' newtons.'
        }, pts);
        // A 5px dot is a fair mouse target and a poor finger one, so each
        // point carries a wider transparent ring that takes the pointer.
        svgEl('circle', { 'class': 'chart-hit', cx: px(r[5]), cy: py(r[6]), r: 14 }, g);
        svgEl('circle', { cx: px(r[5]), cy: py(r[6]), r: 5 }, g);

        g._tip = function () {
          tip.innerHTML = '<b>Set ' + r[0] + ', hang point ' + r[1] + '</b>' +
            lean + ', ' + r[4] + ' kg<br>' +
            'Pitch <span>' + minus(r[5], 2) + ' N·m</span><br>' +
            'Lift error <span>' + minus(r[6], 3) + ' N</span>';
          // Held clear of the plot edges, since the tip is centred on its
          // point, and dropped below a point near the top so it is not cut
          // off by the bar or the edge of the window.
          tip.style.left = Math.min(W - 70, Math.max(100, 16 + px(r[5]))) + 'px';
          tip.style.top = (16 + py(r[6])) + 'px';
          tip.classList.toggle('is-below', py(r[6]) < 110);
        };
      });

      plot.appendChild(tip);
      if (pinned) pin(null);
      // The points the hint was pointing at have just been replaced.
      if (hint) hint.stop();
    }

    /* One tip, moved between points. Hover and focus show it, and it glides
       from one point to the next rather than blinking out and back in. A
       finger has no hover, so a tap pins it to that point instead; tapping
       the same point again, anywhere off the plot, or Escape puts it away. */
    var pinned = null;
    function showTip(g) {
      if (!g || !g._tip) return;
      var wasOn = tip.classList.contains('is-on');
      tip.classList.toggle('is-moving', wasOn);
      g._tip();
      tip.classList.add('is-on');
    }
    function hideTip() {
      tip.classList.remove('is-on', 'is-moving');
    }
    function pin(g) {
      if (pinned) pinned.classList.remove('is-pinned');
      pinned = g;
      if (g) { g.classList.add('is-pinned'); showTip(g); }
      else hideTip();
    }

    plot.addEventListener('pointerover', function (e) {
      if (e.pointerType !== 'mouse') return;
      var g = e.target.closest('.chart-pt');
      if (g) showTip(g);
    });
    plot.addEventListener('pointerout', function (e) {
      if (e.pointerType !== 'mouse') return;
      var g = e.target.closest('.chart-pt');
      if (!g || g.contains(e.relatedTarget)) return;
      if (pinned) showTip(pinned);
      else hideTip();
    });
    plot.addEventListener('click', function (e) {
      var g = e.target.closest('.chart-pt');
      if (g) pin(pinned === g ? null : g);
      else if (pinned) pin(null);
    });
    plot.addEventListener('focusin', function (e) {
      var g = e.target.closest('.chart-pt');
      if (g) showTip(g);
    });
    plot.addEventListener('focusout', function (e) {
      if (plot.contains(e.relatedTarget)) return;
      if (pinned) pin(null);
      else hideTip();
    });
    plot.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && tip.classList.contains('is-on')) {
        e.stopPropagation();
        if (pinned) pinned.classList.remove('is-pinned');
        pinned = null;
        hideTip();
      }
    });
    document.addEventListener('pointerdown', function (e) {
      if (pinned && !plot.contains(e.target)) pin(null);
    });

    // Said for a screen reader only. On screen the hint below shows it, and
    // a visitor without JS has the static image, which does none of this.
    var cap = fig.querySelector('figcaption');
    if (cap) {
      var sr = document.createElement('span');
      sr.className = 'sr-only';
      sr.textContent = ' Hover, tap or tab through the points for each case.';
      cap.appendChild(sr);
    }

    var hint = null;
    draw();
    hint = chartHint(plot, showTip, hideTip, pin);
    if ('ResizeObserver' in window) new ResizeObserver(draw).observe(plot);
    else window.addEventListener('resize', draw);
  }

  /* Chart hint. The caption used to say "Hover, tap or tab through the
     points", which nobody reads. Instead, the first time the plot is well
     into view, a pointer glides onto one point, presses it, and the real
     tooltip opens through the chart's own showTip; then it moves to a second
     point and does it again, and fades. An arrow on a mouse, a fingertip on
     a touch screen. It never takes input (pointer-events: none) and it gives
     way for good to the first real hover, press, focus or key in the plot,
     or to the plot being scrolled away. A small cursor-on-dot button is left
     in the empty top right corner, the one cue that stays once the hint has
     gone, and a press on it plays the hint again. Keyboard users never meet
     it: it is out of the tab order, and the caption still carries the words
     for a screen reader. With reduced motion there is no glide, only the
     pointer resting on one point with its tip open, briefly. */
  var HINT_ARROW = {
    svg: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">' +
      '<path class="chart-hint-solid" d="M4.04 4.69a.5.5 0 0 1 .65-.65l16 6.5a.5.5 0 0 1-.06.95l-6.13 1.58a2 2 0 0 0-1.43 1.43l-1.58 6.13a.5.5 0 0 1-.95.06z"/></svg>',
    hot: [3.9, 3.9]
  };
  var HINT_FINGER = {
    svg: '<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true" focusable="false">' +
      '<path class="chart-hint-hand" d="M6 14V4a2 2 0 0 1 4 0v5a2 2 0 0 1 4 0v1a2 2 0 0 1 4 0v1a2 2 0 0 1 4 0v3a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-6-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15z"/>' +
      '<path class="chart-hint-line" d="M10 9v3.5M14 10v2.5M18 11v2"/></svg>',
    hot: [9.3, 2.3]
  };

  function chartHint(plot, showTip, hideTip, pin) {
    var reduceQ = window.matchMedia('(prefers-reduced-motion: reduce)');
    var coarseQ = window.matchMedia('(pointer: coarse)');

    var el = document.createElement('div');
    el.className = 'chart-hint';
    el.setAttribute('aria-hidden', 'true');

    var replay = document.createElement('button');
    replay.type = 'button';
    replay.className = 'chart-hint-replay';
    replay.tabIndex = -1;
    replay.setAttribute('aria-hidden', 'true');
    replay.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">' +
      '<circle cx="8" cy="8" r="3.2" fill="currentColor"/>' +
      '<path d="M11.2 11.6a.4.4 0 0 1 .5-.5l8.6 3.5a.4.4 0 0 1 0 .75l-3.2.85a1.5 1.5 0 0 0-1.05 1.05l-.85 3.2a.4.4 0 0 1-.75 0z" ' +
      'fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>';

    var timers = [], playing = false, done = false, auto = false, glyph = HINT_ARROW, ringed = null, pending = 0;

    function mount() {
      if (!el.isConnected) plot.appendChild(el);
      if (!replay.isConnected) plot.appendChild(replay);
    }
    function at(ms, fn) { timers.push(setTimeout(fn, ms)); }
    function clear() { timers.forEach(clearTimeout); timers = []; }

    // A point's centre in the plot's own coordinates, read off the drawn
    // dot so it holds whatever width the chart was drawn at.
    function centre(g) {
      var d = g.querySelector('circle:not(.chart-hit)').getBoundingClientRect();
      var p = plot.getBoundingClientRect();
      return { x: d.left + d.width / 2 - p.left, y: d.top + d.height / 2 - p.top };
    }
    // Two well spaced points, one left of centre and one right, both low
    // enough that the tip opens above them and clear of the pointer.
    function pick() {
      var w = plot.clientWidth, h = plot.clientHeight;
      var pts = Array.prototype.map.call(plot.querySelectorAll('.chart-pt'), function (g) {
        return { g: g, c: centre(g) };
      }).filter(function (p) { return p.c.y > 140; });
      function near(tx, ty, not) {
        var best = null, bd = Infinity;
        pts.forEach(function (p) {
          if (p === not) return;
          var d = Math.pow(p.c.x - tx, 2) + Math.pow(p.c.y - ty, 2);
          if (d < bd) { bd = d; best = p; }
        });
        return best;
      }
      var a = near(w * .28, h * .5);
      var b = a && near(w * .72, h * .72, a);
      return b ? [a.g, b.g] : null;
    }

    function moveTo(g, dx, dy, glide) {
      var c = centre(g);
      var x = Math.max(4, Math.min(plot.clientWidth - 30, c.x + (dx || 0)));
      var y = Math.max(4, Math.min(plot.clientHeight - 30, c.y + (dy || 0)));
      el.classList.toggle('is-gliding', !!glide);
      el.style.transform = 'translate(' + (x - glyph.hot[0]) + 'px,' + (y - glyph.hot[1]) + 'px)';
    }
    function ring(g) {
      if (ringed) ringed.classList.remove('is-hinted');
      ringed = g;
      if (g) g.classList.add('is-hinted');
    }
    function press(g) {
      var c = centre(g);
      var r = document.createElement('span');
      r.className = 'chart-hint-ripple';
      r.style.left = c.x + 'px';
      r.style.top = c.y + 'px';
      plot.appendChild(r);
      var svg = el.querySelector('svg');
      if (svg.animate) {
        svg.animate([{ transform: 'scale(1)' }, { transform: 'scale(.82)', offset: .35 }, { transform: 'scale(1)' }],
          { duration: 380, easing: 'cubic-bezier(.4, 0, .2, 1)' });
        r.animate([{ transform: 'translate(-50%, -50%) scale(.3)', opacity: .9 },
          { transform: 'translate(-50%, -50%) scale(1.6)', opacity: 0 }],
          { duration: 700, easing: 'cubic-bezier(.16, 1, .3, 1)', fill: 'forwards' });
      }
      setTimeout(function () { r.remove(); }, 720);
      ring(g);
      showTip(g);
    }

    function play(first) {
      auto = !!first;
      mount();
      clear();
      pin(null);
      var pair = pick();
      if (!pair) return finish();
      playing = true;
      replay.classList.remove('is-on');
      glyph = coarseQ.matches ? HINT_FINGER : HINT_ARROW;
      el.innerHTML = glyph.svg;
      el.classList.toggle('is-finger', glyph === HINT_FINGER);

      if (reduceQ.matches) {
        moveTo(pair[0]);
        el.classList.add('is-on');
        ring(pair[0]);
        showTip(pair[0]);
        at(2600, finish);
        return;
      }
      // Comes in from below and to the right of the first point, eases
      // onto it, presses, and moves on. A mouse pointer leaves its tip
      // behind as it goes, the way a hover does; a finger's tip stays
      // pinned until the next tap, then glides across, the way a tap does.
      moveTo(pair[0], 64, 52, false);
      void el.offsetWidth;
      el.classList.add('is-on');
      at(260, function () { moveTo(pair[0], 0, 0, true); });
      at(1200, function () { press(pair[0]); });
      at(2700, function () {
        if (glyph === HINT_ARROW) { ring(null); hideTip(); }
        moveTo(pair[1], 0, 0, true);
      });
      at(3640, function () { press(pair[1]); });
      at(5200, finish);
    }

    function finish() {
      clear();
      if (playing) { ring(null); hideTip(); }
      playing = false;
      done = true;
      el.classList.remove('is-on', 'is-gliding');
      mount();
      replay.classList.add('is-on');
    }

    // forGood: a real visitor did something, so the hint never comes back
    // on its own. Called from draw() without it after a redraw.
    function stop(forGood) {
      if (forGood) done = true;
      clearTimeout(pending); pending = 0;
      if (playing || (forGood && !done)) finish();
      else mount();
    }

    // Capture phase, so the hint has put its tip away before the chart's
    // own handlers open the visitor's.
    function real(e) {
      if (replay.contains(e.target)) return;
      if (e.type === 'pointerover' && !e.target.closest('.chart-pt')) return;
      if (e.type === 'pointerdown' && e.pointerType === 'touch') return;
      stop(true);
    }
    ['pointerdown', 'pointerover', 'click', 'focusin', 'keydown'].forEach(function (t) {
      plot.addEventListener(t, real, true);
    });
    // A mouse that actually moved over the plot. The page scrolling under a
    // still mouse fires moves too, at the same screen position, so those
    // are let through. A replay asked for by the button is not stopped by
    // the mouse simply leaving the button, only by a point or a press.
    var lx = null, ly = null;
    document.addEventListener('pointermove', function (e) {
      if (e.pointerType !== 'mouse') return;
      var moved = lx === null || e.clientX !== lx || e.clientY !== ly;
      lx = e.clientX; ly = e.clientY;
      if (moved && (auto || !playing) && plot.contains(e.target) && !replay.contains(e.target)) stop(true);
    }, { passive: true });

    replay.addEventListener('click', function () { play(); });

    mount();
    if (!('IntersectionObserver' in window)) { finish(); return { stop: stop }; }
    var io = new IntersectionObserver(function (entries) {
      var en = entries[entries.length - 1];
      var seen = en.intersectionRatio >= .7 || en.intersectionRect.height >= window.innerHeight * .6;
      if (playing && en.intersectionRatio < .25) stop(true);
      if (done) { io.disconnect(); if (!playing) finish(); return; }
      if (seen && !pending && !playing) {
        pending = setTimeout(function () { pending = 0; if (!done) play(true); }, 450);
      } else if (!seen && pending) {
        clearTimeout(pending); pending = 0;
      }
    }, { threshold: [0, .25, .7, 1] });
    io.observe(plot);
    return { stop: stop };
  }

  document.querySelectorAll('[data-chart="lift-pitch"]').forEach(initLiftPitch);

  /* ---------------------------------------------------------------------
     Lightbox

     Every figure on a project page, the carousel slides, and any link
     marked data-lightbox (the Gantt chart, the certificate on the home page)
     open here. The Gantt used to be a plain link to the image file, which
     left the reader on a bare image with no way back but the browser's own
     button, and none at all in a browser without one.

     One <dialog>, built on first use. showModal makes the rest of the page
     inert, so Tab stays inside, and Escape arrives as a cancel event. It
     closes four ways: the close button, Escape, a click on the dimmed area
     round the image, and Back, which on a phone is the first thing a thumb
     goes for. Opening pushes a history entry for that, and the other three
     ways of closing go back through it, so Back after a close still leaves
     the page instead of doing nothing.

     The image flies out of the page from where it sat and back to the same
     place on close. That place is measured off the pixels actually drawn,
     since a padded or letterboxed image is smaller than its box. Images in a
     set (a carousel, a pair of photos) step with the arrows, the arrow keys
     or a swipe, and a swipe down puts the viewer away. An image with more
     detail than the screen can show zooms to its own size and drags around.
     Reduced motion gets the same states with no travel.
     --------------------------------------------------------------------- */
  var LB_EASE = 'cubic-bezier(.32, .72, 0, 1)';
  var LB_OK = typeof HTMLDialogElement === 'function';
  var lb = null;

  function still() { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; }

  // Runs an animation and resolves when it ends, or at once with reduced motion.
  function play(el, frames, opts) {
    if (still() || !el.animate) return Promise.resolve();
    return el.animate(frames, opts).finished.catch(function () {});
  }

  function px4(v) { return parseFloat(v) || 0; }

  // The rectangle the image is drawn in: inside its border and padding, and
  // inside the letterbox where object-fit: contain leaves one.
  function drawnRect(img) {
    var r = img.getBoundingClientRect();
    var cs = getComputedStyle(img);
    var l = r.left + px4(cs.borderLeftWidth) + px4(cs.paddingLeft);
    var t = r.top + px4(cs.borderTopWidth) + px4(cs.paddingTop);
    var w = r.width - px4(cs.borderLeftWidth) - px4(cs.borderRightWidth) - px4(cs.paddingLeft) - px4(cs.paddingRight);
    var h = r.height - px4(cs.borderTopWidth) - px4(cs.borderBottomWidth) - px4(cs.paddingTop) - px4(cs.paddingBottom);
    if (cs.objectFit === 'contain' && img.naturalWidth && w > 0 && h > 0) {
      var s = Math.min(w / img.naturalWidth, h / img.naturalHeight);
      var dw = img.naturalWidth * s, dh = img.naturalHeight * s;
      l += (w - dw) / 2; t += (h - dh) / 2; w = dw; h = dh;
    }
    return { left: l, top: t, width: w, height: h };
  }

  // Somewhere the image can fly back to: laid out, and at least partly in view.
  function inView(img) {
    if (!img || !img.isConnected) return false;
    var r = img.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight &&
           r.right > 0 && r.left < window.innerWidth;
  }

  // The transform that puts an element laid out at `to` over `from`.
  function travel(from, to) {
    return 'translate(' + (from.left - to.left) + 'px, ' + (from.top - to.top) + 'px) scale(' +
           (from.width / to.width) + ', ' + (from.height / to.height) + ')';
  }

  // Resolves once the image can be measured and drawn, or gives up waiting.
  function decoded(img) {
    var wait = img.decode ? img.decode().catch(function () {}) : Promise.resolve();
    return Promise.race([wait, new Promise(function (r) { setTimeout(r, 1500); })]);
  }

  function figcap(el) {
    var f = el.closest('figure');
    var c = f && f.querySelector('figcaption');
    return c ? c.textContent.replace(/\s+/g, ' ').trim() : '';
  }

  function buildLightbox() {
    var d = document.createElement('dialog');
    d.className = 'lb';
    d.setAttribute('aria-label', 'Image viewer');
    d.innerHTML =
      '<div class="lb-scrim"></div>' +
      '<div class="lb-stage"><img class="lb-img" alt="" draggable="false"></div>' +
      '<div class="lb-bar">' +
        '<span class="lb-count" aria-live="polite"></span>' +
        '<button type="button" class="lb-btn lb-zoom" aria-label="Zoom in">' + ICON.zoomIn + '</button>' +
        '<button type="button" class="lb-btn lb-close" aria-label="Close">' + ICON.close + '</button>' +
      '</div>' +
      '<button type="button" class="lb-btn lb-nav lb-prev" aria-label="Previous image">' + ICON.prev + '</button>' +
      '<button type="button" class="lb-btn lb-nav lb-next" aria-label="Next image">' + ICON.next + '</button>' +
      '<p class="lb-cap"></p>';
    document.body.appendChild(d);

    var o = {
      d: d,
      scrim: d.querySelector('.lb-scrim'),
      stage: d.querySelector('.lb-stage'),
      img: d.querySelector('.lb-img'),
      bar: d.querySelector('.lb-bar'),
      count: d.querySelector('.lb-count'),
      zoomBtn: d.querySelector('.lb-zoom'),
      closeBtn: d.querySelector('.lb-close'),
      prevBtn: d.querySelector('.lb-prev'),
      nextBtn: d.querySelector('.lb-next'),
      cap: d.querySelector('.lb-cap'),
      items: [], i: 0, item: null, from: null, onIndex: null,
      open: false, closing: false, busy: false,
      zoomed: false, zoomable: false, fit: null, zw: 0, zh: 0,
      stamp: 0, token: 0, backTimer: 0, noClick: false
    };

    o.closeBtn.addEventListener('click', requestClose);
    o.prevBtn.addEventListener('click', function () { go(-1); });
    o.nextBtn.addEventListener('click', function () { go(1); });
    o.zoomBtn.addEventListener('click', function () { setZoom(!o.zoomed); });

    // Escape. Taken over so the close can animate and go through history.
    d.addEventListener('cancel', function (e) { e.preventDefault(); requestClose(); });
    // Closed from outside, which a browser may do on a second Escape without
    // waiting for the animation. Tidy up without one.
    d.addEventListener('close', function () { if (o.open) finish(); });

    /* Keys, heard on the document so they work wherever focus is. Arrows step
       through the set, or pan a zoomed image. Tab is kept to the viewer's own
       controls: a modal dialog stops focus reaching the page, but left alone
       it still wanders out to the browser's address bar and back. */
    document.addEventListener('keydown', function (e) {
      if (!o.open || o.closing) return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        var dir = e.key === 'ArrowLeft' ? -1 : 1;
        if (o.zoomed) o.stage.scrollBy({ left: dir * 120, behavior: still() ? 'auto' : 'smooth' });
        else go(dir);
      } else if (e.key === 'Tab') {
        var list = controls();
        if (!list.length) return;
        var at = list.indexOf(document.activeElement);
        var to = e.shiftKey ? (at <= 0 ? list.length - 1 : at - 1) : (at === -1 || at === list.length - 1 ? 0 : at + 1);
        e.preventDefault();
        list[to].focus();
      }
    });

    /* Clicks. On the image, a zoom in or out where there is detail to zoom
       into. Anywhere else that is not a control, the dimmed area, the space
       round a small image, the caption strip, it closes. Taps are handled
       here and not on pointerup so the click that follows a closing tap has
       nothing left to land on underneath. */
    d.addEventListener('click', function (e) {
      if (o.noClick) { o.noClick = false; return; }
      if (e.target.closest('button')) return;
      if (e.target === o.img) {
        if (o.zoomed) setZoom(false);
        else if (o.zoomable) setZoom(true, { x: e.clientX, y: e.clientY });
        return;
      }
      if (o.zoomed) { setZoom(false); return; }
      requestClose();
    });

    /* Drags. Unzoomed, a sideways drag steps through the set with the image
       held under the finger, and a drag down lets the image go and the page
       show back through, closing past a point. Zoomed, a mouse drag pans; a
       finger pans natively, since the stage scrolls then. */
    var g = null;
    o.stage.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (o.closing || o.busy) return;
      if (o.zoomed && e.pointerType !== 'mouse') return;
      g = { x: e.clientX, y: e.clientY, sl: o.stage.scrollLeft, st: o.stage.scrollTop,
            id: e.pointerId, axis: '', moved: false };
    });
    o.stage.addEventListener('pointermove', function (e) {
      if (!g || e.pointerId !== g.id) return;
      var dx = e.clientX - g.x, dy = e.clientY - g.y;
      if (!g.moved) {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        g.moved = true;
        g.axis = o.zoomed ? 'pan' : Math.abs(dx) > Math.abs(dy) ? 'x' : dy > 0 ? 'down' : 'none';
        try { o.stage.setPointerCapture(e.pointerId); } catch (err) { /* already gone */ }
        d.classList.add('is-dragging');
      }
      if (g.axis === 'pan') {
        o.stage.scrollLeft = g.sl - dx;
        o.stage.scrollTop = g.st - dy;
      } else if (g.axis === 'x') {
        var n = o.items.length;
        var edge = (o.i === 0 && dx > 0) || (o.i === n - 1 && dx < 0);
        o.img.style.transform = 'translateX(' + (edge ? dx * 0.3 : dx) + 'px)';
      } else if (g.axis === 'down') {
        var p = Math.max(0, dy);
        o.img.style.transform = 'translateY(' + p + 'px) scale(' + (1 - Math.min(p / window.innerHeight, 0.4) * 0.5) + ')';
        o.scrim.style.opacity = String(1 - Math.min(p / 420, 0.75));
      }
    });
    function release(e) {
      if (!g || e.pointerId !== g.id) return;
      var gg = g;
      g = null;
      d.classList.remove('is-dragging');
      if (!gg.moved) return;
      o.noClick = true;
      setTimeout(function () { o.noClick = false; }, 0);
      var dx = e.clientX - gg.x, dy = e.clientY - gg.y;
      var gone = e.type === 'pointercancel';
      if (gg.axis === 'x' && !gone && Math.abs(dx) > 60 && canGo(dx < 0 ? 1 : -1)) go(dx < 0 ? 1 : -1);
      else if (gg.axis === 'down' && !gone && dy > 110) requestClose();
      else if (gg.axis === 'x' || gg.axis === 'down') settle();
    }
    o.stage.addEventListener('pointerup', release);
    o.stage.addEventListener('pointercancel', release);

    window.addEventListener('resize', function () { if (o.open && !o.closing) fitSize(); });

    // Back, while open, closes it.
    window.addEventListener('popstate', function () { if (o.open && !o.closing) closeNow(); });

    return o;
  }

  // A drag that did not commit springs back to where it was.
  function settle() {
    var t = lb.img.style.transform;
    var s = lb.scrim.style.opacity;
    lb.img.style.transform = '';
    lb.scrim.style.opacity = '';
    play(lb.img, [{ transform: t || 'none' }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.34, 1.4, .64, 1)' });
    if (s) play(lb.scrim, [{ opacity: s }, { opacity: 1 }], { duration: 300, easing: 'ease-out' });
  }

  // The viewer's buttons that are on show and live, in tab order.
  function controls() {
    return [lb.zoomBtn, lb.closeBtn, lb.prevBtn, lb.nextBtn].filter(function (b) {
      return !b.disabled && b.getClientRects().length && getComputedStyle(b).pointerEvents !== 'none';
    });
  }

  function canGo(dir) {
    var j = lb.i + dir;
    return j >= 0 && j < lb.items.length;
  }

  /* Sizes the image to fit the stage. A small file is let up to one and a
     half times its own size and no further; a link to a full-size file has
     no such cap, since what is showing may be its thumbnail. Zoom is on
     offer where the file holds a quarter more detail than the fit shows. */
  function fitSize() {
    var cs = getComputedStyle(lb.stage);
    var aw = lb.stage.clientWidth - px4(cs.paddingLeft) - px4(cs.paddingRight);
    var ah = lb.stage.clientHeight - px4(cs.paddingTop) - px4(cs.paddingBottom);
    var nw = lb.img.naturalWidth || 1, nh = lb.img.naturalHeight || 1;
    var cap = lb.item && lb.item.full ? Infinity : nw * 1.5;
    var s = Math.max(0.01, Math.min(aw / nw, ah / nh, cap / nw));
    lb.fit = { w: nw * s, h: nh * s };
    lb.zw = Math.min(nw, lb.fit.w * 4);
    lb.zh = lb.zw * nh / nw;
    lb.zoomable = lb.zw > lb.fit.w * 1.25;
    if (!lb.zoomable && lb.zoomed) lb.zoomed = false;
    lb.d.classList.toggle('can-zoom', lb.zoomable);
    lb.d.classList.toggle('is-zoomed', lb.zoomed);
    lb.img.style.width = (lb.zoomed ? lb.zw : lb.fit.w) + 'px';
    lb.img.style.height = (lb.zoomed ? lb.zh : lb.fit.h) + 'px';
  }

  // Zooms in or out, keeping the point under the pointer where it was.
  function setZoom(on, at, instant) {
    if (on && !lb.zoomable) return;
    if (on === lb.zoomed) return;
    var before = lb.img.getBoundingClientRect();
    lb.zoomed = on;
    lb.zoomBtn.innerHTML = on ? ICON.zoomOut : ICON.zoomIn;
    lb.zoomBtn.setAttribute('aria-label', on ? 'Zoom out' : 'Zoom in');
    fitSize();
    if (on) {
      var sr = lb.stage.getBoundingClientRect();
      var fx = at ? (at.x - before.left) / before.width : 0.5;
      var fy = at ? (at.y - before.top) / before.height : 0.5;
      var ox = at ? at.x - sr.left : sr.width / 2;
      var oy = at ? at.y - sr.top : sr.height / 2;
      lb.stage.scrollLeft = lb.img.offsetLeft + fx * lb.zw - ox;
      lb.stage.scrollTop = lb.img.offsetTop + fy * lb.zh - oy;
    }
    if (instant) return;
    var after = lb.img.getBoundingClientRect();
    play(lb.img, [{ transform: travel(before, after) }, { transform: 'none' }],
      { duration: 420, easing: LB_EASE });
  }

  // Puts item i on the stage: picture, words, counter and arrows.
  function setItem(i) {
    var it = lb.items[i];
    lb.i = i;
    lb.item = it;
    lb.zoomed = false;
    lb.d.classList.remove('is-zoomed');
    lb.zoomBtn.innerHTML = ICON.zoomIn;
    lb.zoomBtn.setAttribute('aria-label', 'Zoom in');
    lb.stage.scrollLeft = lb.stage.scrollTop = 0;
    lb.img.style.transform = '';
    lb.img.src = it.img.currentSrc || it.img.src;
    lb.img.alt = it.alt || it.img.alt || '';
    // Dressed the way it is on the page: a plot keeps its card and hairline,
    // a cut-out photo stays bare, so nothing changes colour in flight.
    var cs = getComputedStyle(it.img);
    var bare = cs.borderTopStyle === 'none' || px4(cs.borderTopWidth) === 0;
    lb.img.style.background = cs.backgroundColor;
    lb.img.style.borderColor = bare ? 'transparent' : cs.borderTopColor;
    lb.cap.textContent = it.caption || '';
    lb.cap.hidden = !it.caption;
    var n = lb.items.length;
    lb.d.classList.toggle('is-set', n > 1);
    lb.count.textContent = n > 1 ? (i + 1) + ' / ' + n : '';
    // An arrow that has just run out drops focus to the page if it had it,
    // so focus moves to the other arrow, or the close button, first.
    var had = document.activeElement;
    lb.prevBtn.disabled = i === 0;
    lb.nextBtn.disabled = i === n - 1;
    if (had && had.disabled && lb.d.contains(had)) {
      (had === lb.prevBtn && !lb.nextBtn.disabled ? lb.nextBtn :
       had === lb.nextBtn && !lb.prevBtn.disabled ? lb.prevBtn : lb.closeBtn).focus({ preventScroll: true });
    }

    // The page shows a thumbnail where a link names a bigger file. That
    // comes in behind, already at the fitted size, so nothing moves.
    var tok = ++lb.token;
    if (it.full && it.full !== lb.img.src) {
      var hi = new Image();
      hi.src = it.full;
      decoded(hi).then(function () {
        if (tok !== lb.token || !lb.open || !hi.naturalWidth) return;
        lb.img.src = it.full;
        fitSize();
      });
    }
  }

  function chrome() { return [lb.bar, lb.cap, lb.prevBtn, lb.nextBtn]; }

  function openLightbox(items, index, from, onIndex) {
    if (!items.length) return;
    if (!LB_OK) {
      var it0 = items[index] || items[0];
      window.location.href = it0.full || it0.img.currentSrc || it0.img.src;
      return;
    }
    if (!lb) lb = buildLightbox();
    if (lb.open) return;
    lb.items = items;
    lb.from = from;
    lb.onIndex = onIndex || null;
    lb.open = true;
    lb.closing = false;
    lb.busy = true;

    setItem(Math.max(0, Math.min(index, items.length - 1)));
    lb.d.classList.add('is-pending');
    document.documentElement.classList.add('lb-lock');
    lb.d.showModal();
    lb.closeBtn.focus({ preventScroll: true });

    lb.stamp = Date.now();
    try { history.pushState({ lightbox: lb.stamp }, ''); } catch (err) { lb.stamp = 0; }

    var src = lb.item.img;
    decoded(lb.img).then(function () {
      if (!lb.open || lb.closing) return;
      fitSize();
      lb.d.classList.remove('is-pending');
      lb.busy = false;
      var to = lb.img.getBoundingClientRect();
      var back = inView(src) && to.width ? drawnRect(src) : null;

      play(lb.scrim, [{ opacity: 0 }, { opacity: 1 }], { duration: 360, easing: 'ease-out' });
      chrome().forEach(function (el) {
        play(el, [{ opacity: 0, translate: '0 6px' }, { opacity: 1, translate: '0 0' }],
          { duration: 320, delay: 140, easing: LB_EASE, fill: 'backwards' });
      });
      if (back) {
        src.style.visibility = 'hidden';
        play(lb.img, [{ transform: travel(back, to) }, { transform: 'none' }],
          { duration: 520, easing: LB_EASE }).then(function () { src.style.visibility = ''; });
      } else {
        play(lb.img, [{ opacity: 0, transform: 'scale(.94)' }, { opacity: 1, transform: 'none' }],
          { duration: 360, easing: LB_EASE });
      }
    });
  }

  /* Steps through the set. The current image slides a little the way it is
     going and fades, the next comes in from the other side, and a swipe that
     is part way across carries on from where the finger left it. */
  function go(dir) {
    if (!lb.open || lb.closing || lb.busy || !canGo(dir)) return;
    lb.busy = true;
    var from = lb.img.style.transform || 'none';
    lb.img.style.transform = '';
    var j = lb.i + dir;
    Promise.all([
      play(lb.img, [{ transform: from, opacity: 1 }, { transform: 'translateX(' + (-48 * dir) + 'px) scale(.97)', opacity: 0 }],
        { duration: 160, easing: 'ease-in', fill: 'forwards' }),
      play(lb.cap, [{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: 'forwards' })
    ]).then(function () {
      setItem(j);
      return decoded(lb.img);
    }).then(function () {
      fitSize();
      lb.img.getAnimations().forEach(function (a) { a.cancel(); });
      lb.cap.getAnimations().forEach(function (a) { a.cancel(); });
      lb.busy = false;
      play(lb.img, [{ transform: 'translateX(' + (48 * dir) + 'px) scale(.97)', opacity: 0 }, { transform: 'none', opacity: 1 }],
        { duration: 380, easing: LB_EASE });
      play(lb.cap, [{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: 'ease-out' });
    });
  }

  // Every way of closing but Back comes here, and goes through Back.
  function requestClose() {
    if (!lb || !lb.open || lb.closing) return;
    if (lb.stamp && history.state && history.state.lightbox === lb.stamp) {
      history.back();
      // popstate closes it. Should that never arrive, close anyway.
      lb.backTimer = setTimeout(closeNow, 450);
    } else {
      closeNow();
    }
  }

  function closeNow() {
    if (!lb.open || lb.closing) return;
    lb.closing = true;
    clearTimeout(lb.backTimer);
    // A carousel goes to the slide the reader got to, so that is where the
    // image lands.
    if (lb.onIndex) lb.onIndex(lb.i);

    var cur = lb.img.getBoundingClientRect();
    var fade = lb.scrim.style.opacity || '1';
    lb.img.getAnimations().forEach(function (a) { a.cancel(); });
    lb.img.style.transform = '';
    lb.scrim.style.opacity = '';
    setZoom(false, null, true);
    var base = lb.img.getBoundingClientRect();
    var src = lb.item.img;
    var dest = inView(src) && base.width ? drawnRect(src) : null;

    var runs = [
      play(lb.scrim, [{ opacity: fade }, { opacity: 0 }], { duration: 380, easing: 'ease-out', fill: 'forwards' })
    ];
    chrome().forEach(function (el) {
      runs.push(play(el, [{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: 'ease-out', fill: 'forwards' }));
    });
    if (dest) {
      src.style.visibility = 'hidden';
      runs.push(play(lb.img, [{ transform: travel(cur, base) }, { transform: travel(dest, base) }],
        { duration: 440, easing: LB_EASE, fill: 'forwards' }));
    } else {
      runs.push(play(lb.img, [{ transform: travel(cur, base), opacity: 1 }, { transform: travel(cur, base) + ' scale(.94)', opacity: 0 }],
        { duration: 240, easing: 'ease-in', fill: 'forwards' }));
    }
    Promise.all(runs).then(finish);
  }

  // Back to the page: dialog shut, scroll free, focus where it came from.
  function finish() {
    var wasOurs = lb.stamp && history.state && history.state.lightbox === lb.stamp;
    lb.open = false;
    lb.busy = false;
    clearTimeout(lb.backTimer);
    if (lb.d.open) lb.d.close();
    lb.d.getAnimations({ subtree: true }).forEach(function (a) { a.cancel(); });
    lb.img.style.transform = '';
    lb.scrim.style.opacity = '';
    lb.items.forEach(function (it) { it.img.style.visibility = ''; });
    document.documentElement.classList.remove('lb-lock');
    lb.closing = false;
    lb.token++;
    var to = (lb.item && lb.item.trigger) || lb.from;
    if (to && to.isConnected) to.focus({ preventScroll: true });
    // Closed from outside with our entry still on top: take it off, so Back
    // is not left with a step that does nothing.
    if (wasOurs) history.back();
  }

  // A reload while open lands on the viewer's history entry with no viewer.
  if (history.state && history.state.lightbox) {
    try { history.replaceState(null, ''); } catch (err) { /* nothing to undo */ }
  }

  // Links to a full image: the Gantt chart, the certificate. Still links,
  // so a new tab, or a browser without <dialog>, gets the file.
  document.querySelectorAll('a[data-lightbox]').forEach(function (a) {
    var img = a.querySelector('img');
    if (!img || !LB_OK) return;
    a.setAttribute('aria-haspopup', 'dialog');
    a.addEventListener('click', function (e) {
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button) return;
      e.preventDefault();
      openLightbox([{ img: img, full: a.href, alt: a.dataset.alt || img.alt, caption: figcap(a) }], 0, a);
    });
  });

  // Figures in a project page. A pair of photos opens as a set of two.
  if (LB_OK) {
    document.querySelectorAll('.prose figure img').forEach(function (img) {
      if (img.closest('a, .carousel, .chart-plot')) return;
      img.classList.add('is-zoomable');
      img.tabIndex = 0;
      img.setAttribute('role', 'button');
      img.setAttribute('aria-haspopup', 'dialog');
      function open() {
        var grid = img.closest('.figure-grid');
        var set = grid ? Array.prototype.slice.call(grid.querySelectorAll('img.is-zoomable')) : [img];
        openLightbox(set.map(function (im) {
          return { img: im, caption: figcap(im), trigger: im };
        }), set.indexOf(img), img);
      }
      img.addEventListener('click', open);
      img.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
      });
    });
  }
})();

/* =========================================================================
   Circuit view

   Scroll position drives a lap, one for one: a tenth of the page is a tenth
   of the lap, so the car holds a steady speed the whole way down. The section
   markers are then placed onto the path at their own share of the scroll, so
   the car is exactly on a marker when that section reaches the top of the
   viewport, whatever the section heights are. Reaching the footer completes
   the lap.

   The car does not move. It sits at the SVG origin pointing up the screen,
   and the track group takes the inverse transform, so the circuit slides and
   turns underneath it: a window onto the part of the lap you are in rather
   than the whole map.

   Two shapes of track run through the same code. The home page carries a
   hand-drawn closed circuit in its markup. A project page has no circuit of
   its own, so one is generated from its <h2> headings at load: an open path
   from pit exit to the flag, an out lap rather than a lap. Everything below
   works off the markup inside the strip and a data-mode, so neither case
   knows about the other.
   ========================================================================= */

(function () {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  /* Two renderers over the same geometry and the same scroll mapping: the
     flat map below, and the helicopter view in circuit3d.js. Either can be
     up at any time and the button at the foot of the page swaps them, so the
     choice is the reader's rather than a build-time one.

     3D is the default where it loaded. A choice is remembered, and
     ?circuit=2d or ?circuit=3d overrides both for that load without being
     remembered, which keeps a link to one of them honest. */
  var has3d = !!window.Circuit3D;
  var flag = /[?&]circuit=(2d|3d)/.exec(location.search);

  function stored() {
    try { return localStorage.getItem('circuit-view'); } catch (e) { return null; }
  }
  function remember(m) {
    try { localStorage.setItem('circuit-view', m); } catch (e) {}
  }

  var mode = !has3d ? '2d' : flag ? flag[1] : stored() === '2d' ? '2d' : '3d';

  /* ---------------------------- the component ---------------------------
     Takes a populated .circuit element. Parts are found by class, not id,
     so a generated strip and the hand-written one are interchangeable. */
  function initCircuit(root) {
    var path = root.querySelector('.circuit-kerb');
    var line = root.querySelector('.circuit-line');
    var win = root.querySelector('.circuit-window');
    var world = root.querySelector('.circuit-world');
    var label = root.querySelector('.circuit-label');
    var next = root.querySelector('.circuit-next');
    var nextName = root.querySelector('.circuit-next-v');
    var dots = Array.prototype.slice.call(root.querySelectorAll('.circuit-dots circle'));
    if (!path || !path.getTotalLength || !dots.length) return;

    // A lap closes on itself and wraps at the seam. An out lap does not: it
    // starts at the pit exit and ends at the flag, so distances are clamped
    // rather than taken modulo, and nothing resets at the end.
    var closed = root.dataset.mode !== 'outlap';

    // Swapping renderers moves the Next chip out of the map and back, so
    // where it came from is kept rather than guessed at.
    var dAttr = '';
    var built2d = false;
    var nextHome = next.parentNode, nextAfter = next.nextSibling;
    var toggle = null, tuner = null;

    // How much road is lit either side of the car, in track units. The frame
    // is 84 units ahead of the car and 36 behind, so both run past its edges
    // and the ends of the dash never show.
    var WIN_AHEAD = 108;
    var WIN_BACK = 60;
    var total = 0;
    var stops = [];
    var maxScroll = 1;
    var ready = false;
    var hovering = null;
    var currentIndex = -1;
    var nextIndex = null;
    var FINISH = -1;   // the chip past the last corner of an out lap
    // Heading in degrees, eased toward the tangent rather than snapped to it.
    var heading = null;
    // A lap being run out under its own power rather than by the scroll.
    var lapRun = null;
    // The band, where it is the renderer in use. Null means the flat strip
    // is drawing instead.
    var view = null;

    // Distance along the path, wrapped on a closed lap and clamped on an
    // open one, which is the only place the two shapes differ geometrically.
    function at(d) {
      if (closed) return path.getPointAtLength(((d % total) + total) % total);
      return path.getPointAtLength(Math.min(total, Math.max(0, d)));
    }

    /* --------------------------- track furniture ---------------------------
       Kerbs, tyre barriers and the checkered line are not in the markup.
       They are read off the path once at build, so the hand-drawn circuit and
       a generated out lap get the same furniture without either of them
       carrying the geometry a second time.

       The path is walked at a fixed step, and the turn per unit of length at
       each sample gives both the radius of the road there and which side the
       inside of the corner is on. Tighter than R40 is a corner and takes a
       kerb on the inside. Tighter than R25 also takes a tyre barrier round
       the outside, which is where they go in life. Straights take nothing, so
       the strip stays quiet between corners. */
    var SVGNS = 'http://www.w3.org/2000/svg';
    var ROAD = 5.2;                 // road width, matching the stroke in CSS
    var KERB_AT = ROAD / 2 + 0.45;  // kerb centreline, just off the road edge
    var WALL_AT = ROAD / 2 + 1.6;   // barriers, set back from the edge
    var CORNER_R = 40;              // tighter than this is a corner
    var TIGHT_R = 18;               // tighter than this also gets barriers
    var DECO_STEP = 1.2;            // sampling step, in track units
    var TYRE_GAP = 1.35;            // spacing of tyres along a barrier
    var WALL_IN = 0.14;             // fraction of a corner left bare each end
    var GRID_SLOTS = 8;             // boxes behind the line, four to a side
    var GRID_LEAD = 3.4;            // line back to the first box
    var GRID_STAGGER = 2.3;         // one box to the next, alternating sides
    var BOX_ARM = 1.2, BOX_W = 2.3, BOX_OFF = 1.25;
    var runs = [];                  // one entry per corner, for the fade

    function el(name, attrs) {
      var node = document.createElementNS(SVGNS, name);
      for (var k in attrs) node.setAttribute(k, attrs[k]);
      return node;
    }

    function wrapPi(a) {
      while (a > Math.PI) a -= 2 * Math.PI;
      while (a < -Math.PI) a += 2 * Math.PI;
      return a;
    }

    // One corner: a kerb polyline down the inside, and on the quick ones a
    // line of tyres spaced evenly along the outside.
    function addCorner(pts, ang, a, b, side, radius, from, to, deco) {
      var g = el('g', { 'class': 'circuit-corner' });
      var kerb = '', wall = [], i;
      for (i = a; i <= b; i++) {
        var nx = -Math.sin(ang[i]) * side, ny = Math.cos(ang[i]) * side;
        kerb += (i === a ? 'M ' : ' L ') +
                n2(pts[i].x + nx * KERB_AT) + ' ' + n2(pts[i].y + ny * KERB_AT);
        wall.push({ x: pts[i].x - nx * WALL_AT, y: pts[i].y - ny * WALL_AT });
      }
      // Three passes over the same line: a grey edge, white over it, then red
      // dashes on top. That is a red and white kerb in three elements rather
      // than one per block of colour, and the edge is what stops the white
      // half of it vanishing into a light page.
      g.appendChild(el('path', { 'class': 'circuit-rumble-edge', d: kerb }));
      g.appendChild(el('path', { 'class': 'circuit-rumble-base', d: kerb }));
      g.appendChild(el('path', { 'class': 'circuit-rumble', d: kerb }));

      // Only the corners quick enough to need a barrier get one, only round
      // the outside, and only across the middle of the corner: a wall run
      // end to end down every bend turns the whole lap into a fence.
      if (radius < TIGHT_R) {
        var segs = [], len = 0;
        for (i = 1; i < wall.length; i++) {
          segs.push(Math.hypot(wall[i].x - wall[i - 1].x, wall[i].y - wall[i - 1].y));
          len += segs[i - 1];
        }
        var stop = len * (1 - WALL_IN);
        var run = 0, mark = len * WALL_IN;
        for (i = 1; i < wall.length; i++) {
          while (segs[i - 1] > 0 && mark <= run + segs[i - 1] && mark <= stop) {
            var t = (mark - run) / segs[i - 1];
            g.appendChild(el('circle', {
              'class': 'circuit-tyre',
              cx: n2(wall[i - 1].x + (wall[i].x - wall[i - 1].x) * t),
              cy: n2(wall[i - 1].y + (wall[i].y - wall[i - 1].y) * t),
              r: '.42'
            }));
            mark += TYRE_GAP;
          }
          run += segs[i - 1];
        }
      }

      runs.push({ g: g, from: from, to: to, far: null });
      deco.appendChild(g);
    }

    // Where the lap begins: a checkered line, and on a closed lap the grid
    // boxes behind it. An out lap starts at a pit exit and gets neither.
    function startLine() {
      var here = closed ? 0 : total;
      var p = at(here);
      var q = at(closed ? 1.5 : total - 1.5);
      var a = closed ? Math.atan2(q.y - p.y, q.x - p.x)
                     : Math.atan2(p.y - q.y, p.x - q.x);
      // The line carries its own place and heading, so the squares are laid
      // out about the origin. The grid boxes each carry their own, so they
      // are siblings of that group rather than children of it.
      var g = el('g', { 'class': 'circuit-flag' });
      var line = el('g', {
        transform: 'translate(' + n2(p.x) + ' ' + n2(p.y) + ') ' +
                   'rotate(' + n2(a * 180 / Math.PI) + ')'
      });
      g.appendChild(line);
      var cols = 6, cell = ROAD / cols;
      for (var r = 0; r < 2; r++) {
        for (var c = 0; c < cols; c++) {
          line.appendChild(el('rect', {
            'class': (r + c) % 2 ? 'circuit-flag-b' : 'circuit-flag-a',
            x: n2(-cell + r * cell), y: n2(-ROAD / 2 + c * cell),
            width: n2(cell), height: n2(cell)
          }));
        }
      }

      // Staggered, the way a grid is: every box is half a row further back
      // than the one before and on the other side of the road. Held to half
      // the road each, so two boxes never meet in the middle.
      if (closed) {
        for (var i = 0; i < GRID_SLOTS; i++) {
          var back = GRID_LEAD + i * GRID_STAGGER;
          var b = at(-back), f = at(-back + 1);
          var box = el('g', {
            transform: 'translate(' + n2(b.x) + ' ' + n2(b.y) + ') rotate(' +
                       n2(Math.atan2(f.y - b.y, f.x - b.x) * 180 / Math.PI) + ')'
          });
          // Not a closed box. A grid box is painted as the front of one: a
          // line across the slot with a short arm trailing back off each end,
          // so the open side faces the way the car goes.
          var y0 = (i % 2 ? 1 : -1) * BOX_OFF - BOX_W / 2, y1 = y0 + BOX_W;
          box.appendChild(el('path', {
            'class': 'circuit-box',
            d: 'M ' + n2(-BOX_ARM) + ' ' + n2(y0) + ' L 0 ' + n2(y0) +
               ' L 0 ' + n2(y1) + ' L ' + n2(-BOX_ARM) + ' ' + n2(y1)
          }));
          g.appendChild(box);
        }
      }
      return g;
    }

    function furnish() {
      var old = root.querySelector('.circuit-deco');
      if (old) old.parentNode.removeChild(old);
      var deco = el('g', { 'class': 'circuit-deco' });
      runs = [];

      var n = Math.max(16, Math.round(total / DECO_STEP));
      var h = total / n;
      // A closed lap's last sample joins back to the first. An open one needs
      // the end point as a sample of its own.
      var m = closed ? n : n + 1;
      var pts = [], ang = [], turn = [], i;
      for (i = 0; i < m; i++) pts.push(at(i * h));
      for (i = 0; i < m - 1; i++) {
        ang.push(Math.atan2(pts[i + 1].y - pts[i].y, pts[i + 1].x - pts[i].x));
      }
      ang.push(closed ? Math.atan2(pts[0].y - pts[m - 1].y, pts[0].x - pts[m - 1].x)
                      : ang[m - 2]);
      for (i = 0; i < m; i++) {
        var prev = i === 0 ? (closed ? m - 1 : 0) : i - 1;
        turn.push(wrapPi(ang[i] - ang[prev]) / h);
      }

      // Consecutive samples turning the same way are one corner. The seam of
      // a closed lap sits on the start/finish straight, so no run is cut in
      // half by it.
      i = 0;
      while (i < m) {
        if (Math.abs(turn[i]) < 1 / CORNER_R) { i++; continue; }
        var a = i, side = turn[i] > 0 ? 1 : -1, sum = 0, count = 0;
        while (i < m && Math.abs(turn[i]) >= 1 / CORNER_R &&
               (turn[i] > 0 ? 1 : -1) === side) {
          sum += Math.abs(turn[i]); count++; i++;
        }
        var b = i - 1;
        // Three samples is under four units of road: a kink, not a corner.
        if (b - a < 2) continue;
        addCorner(pts, ang, a, b, side, count / sum, a * h, b * h, deco);
      }

      // The line and its grid belong to the road under them, so they fade on
      // the same terms as a corner does. The stretch they cover runs back
      // from the seam, which on a closed lap is the last of the lap.
      var flag = startLine();
      var lead = GRID_LEAD + GRID_SLOTS * GRID_STAGGER + BOX_ARM;
      runs.push({
        g: flag,
        from: closed ? total - lead : total - ROAD,
        to: total,
        far: null
      });
      deco.appendChild(flag);
      world.appendChild(deco);
    }

    // Whether any of a stretch of road is inside the lit window, so its
    // furniture can dim along with the far side of the lap.
    function inWindow(s0, s1, d) {
      if (!closed) return s1 > d - WIN_BACK && s0 < d + WIN_AHEAD;
      var a = ((s0 - d) % total + total) % total;
      var b = ((s1 - d) % total + total) % total;
      var back = total - WIN_BACK;
      if (a > b) return true;   // the corner is wrapped around the car
      return a < WIN_AHEAD || b < WIN_AHEAD || a > back || b > back;
    }

    // Under the mobile breakpoint the widget is display:none, and a hidden
    // SVG can report a length of zero, so setup waits until it can measure.
    function build() {
      total = path.getTotalLength();
      if (!total) return false;

      stops = dots.map(function (dot) {
        return {
          dot: dot,
          el: document.querySelector(dot.dataset.target),
          name: dot.dataset.name,
          f: 0,
          scroll: 0
        };
      });

      dAttr = path.getAttribute('d');
      apply(mode);
      mountToggle();
      return true;
    }

    /* ------------------------------ the swap -----------------------------
       Both renderers read the same path and the same scroll mapping, so a
       swap is a matter of which one is on the page: everything measured
       survives it. The flat map's furniture is laid down the first time it
       is asked for rather than at load, since a reader who never leaves the
       helicopter view never needs it. */
    function build2d() {
      if (built2d) return;
      // Every overlay layer traces the same track, so they take their
      // geometry from the one copy in the markup.
      line.setAttribute('d', dAttr);
      win.setAttribute('d', dAttr);
      furnish();
      built2d = true;
    }

    function apply(m) {
      if (m === '3d' && has3d) {
        if (!view) view = window.Circuit3D.create({ d: dAttr, closed: closed });
        if (view) {
          // The mode retints the view, and the car's livery is read off it,
          // so the tint has to land before the livery is read again.
          if (root.dataset.mode) {
            view.el.dataset.mode = root.dataset.mode;
            view.refresh();
          }
          // The 3D view draws the road itself and needs none of the flat
          // map's layers or furniture. The Next chip is the one part of the
          // map that still earns its place there, so the same button moves
          // across rather than a second one being written for it.
          view.el.appendChild(next);
          if (ready) view.el.setAttribute('data-ready', 'true');
          document.documentElement.setAttribute('data-circuit', '3d');
          // The camera is not settled, so the sliders it was found on come
          // with it, but off the reader's path: ?tune=1 asks for them and
          // nothing else shows them. The whole block goes when the numbers
          // are decided.
          if (!tuner && window.Circuit3D.tune && /[?&]tune=1/.test(location.search)) {
            // A width change reflows the page, so the lap is remeasured too.
            tuner = window.Circuit3D.tune({
              onChange: function () { schedule(); remeasure(); }
            });
          }
          if (tuner) tuner.el.hidden = false;
          return '3d';
        }
      }

      // Back to the flat map. The 3D view is disposed rather than hidden: it
      // is the expensive one, and nothing about it is worth keeping warm.
      if (view) { view.dispose(); view = null; }
      if (tuner) tuner.el.hidden = true;
      document.documentElement.removeAttribute('data-circuit');
      if (nextAfter) nextHome.insertBefore(next, nextAfter);
      else nextHome.appendChild(next);
      build2d();
      return '2d';
    }

    /* The switch itself, written here rather than into every page's markup,
       since it only means anything where both renderers can run. It names
       the view it will move to, not the one that is up. */
    function mountToggle() {
      if (!has3d || toggle) return;
      toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'circuit-toggle';
      // The home page floats the theme switch in the same corner, so the
      // pair sit side by side there and this one stands alone elsewhere.
      if (document.querySelector('.theme-float')) toggle.dataset.pair = 'theme';
      // Both labels are in the button and roll past each other, so the swap
      // reads as the button turning over rather than its text being replaced.
      toggle.innerHTML = '<span class="ct-v" data-v="2d" aria-hidden="true">2D</span>' +
                         '<span class="ct-v" data-v="3d" aria-hidden="true">3D</span>';
      relabel();
      toggle.addEventListener('click', function () {
        var to = mode === '3d' ? '2d' : '3d';
        function swap() {
          mode = apply(to);
          remember(mode);
          relabel();
          measure();
          currentIndex = -1;
          nextIndex = null;
          render();
        }

        /* A handover, not a cut. With View Transitions the outgoing strip
           and the incoming one share a name, so the browser morphs one box
           into the other while the old view blurs and shrinks away and the
           new one comes into focus over it (the keyframes are with the
           toggle's styles). The rest of the page, which shifts over as the
           3D view takes more room, cross-fades quickly underneath. Without
           the API, the new strip still fades and sharpens in on its own. */
        var html = document.documentElement;
        if (typeof document.startViewTransition === 'function') {
          html.classList.add('vt-circuit');
          var t = document.startViewTransition(swap);
          var done = function () { html.classList.remove('vt-circuit'); };
          t.finished.then(done, done);
          return;
        }
        swap();
        var el = mode === '3d' && view ? view.el : root;
        if (el.animate) {
          el.animate([
            { opacity: 0, filter: 'blur(10px)', scale: '1.05' },
            { opacity: 1, filter: 'blur(0)', scale: '1' }
          ], { duration: 520, easing: 'cubic-bezier(.16, 1, .3, 1)' });
        }
      });
      document.body.appendChild(toggle);
    }

    function relabel() {
      var to = mode === '3d' ? 'the flat map' : 'the view from above';
      toggle.dataset.show = mode === '3d' ? '2d' : '3d';
      toggle.title = 'Show ' + to;
      toggle.setAttribute('aria-label', 'Show ' + to);
    }

    // A new name in the strip arrives rather than being swapped in.
    function freshen(el) {
      if (!ready || !el.animate) return;
      el.animate([
        { opacity: 0, transform: 'translateY(4px)', filter: 'blur(2px)' },
        { opacity: 1, transform: 'none', filter: 'blur(0)' }
      ], { duration: 340, easing: 'cubic-bezier(.16, 1, .3, 1)' });
    }

    // Held below 1 so there is always scroll left between the last corner and
    // the line, otherwise the lap ends a corner short of finishing.
    var CAP = 0.985;
    // Two corners closer together than this are one corner as far as the eye
    // is concerned, and a pair on the same value would divide by zero below.
    var MIN = 0.004;
    // The least scroll a corner should get to itself, so the end of the page
    // is not three corners in a row.
    var ROOM = 0.03;

    function measure() {
      maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      stops.forEach(function (s, i) {
        if (i === 0 || !s.el) { s.scroll = 0; s.placed = true; return; }
        var top = s.el.getBoundingClientRect().top + window.scrollY - 80;
        // A section near the foot of the page starts below the last
        // scrollable pixel, so scrolling can never put it at the top of the
        // viewport and it has no anchor of its own. It is spread below
        // instead.
        s.placed = top <= maxScroll;
        s.scroll = s.placed ? Math.min(CAP, Math.max(0, top / maxScroll)) : -1;
      });

      // A corner can also have an anchor of its own so late in the page that
      // the corners after it, and the run home, have nothing left. Every one
      // of them wants at least ROOM of the scroll, so a corner that would
      // leave less than that behind it gives up its anchor and is spread with
      // them.
      var n = stops.length;
      for (var m = 1; m < n; m++) {
        if (stops[m].placed && stops[m].scroll > CAP - (n - m) * ROOM) {
          stops[m].placed = false;
          stops[m].scroll = -1;
        }
      }

      /* Corners with nowhere of their own to go.

         A short page, which is most project pages, cannot put any of its
         headings at the top of the viewport, and a long one usually cannot
         manage the last two or three. Those corners are spread evenly over
         the scroll left to them: from the last corner that did get a place of
         its own, up to the next one that does, or to the cap. The run is
         shared with the stretch home, so the flag keeps a share of the scroll
         rather than landing on top of the last corner. */
      for (var i = 1; i < stops.length; i++) {
        var floor = stops[i - 1].scroll;
        if (stops[i].placed && stops[i].scroll >= floor + MIN) continue;
        var j = i;
        while (j + 1 < stops.length &&
               (!stops[j + 1].placed || stops[j + 1].scroll < floor + MIN * (j + 2 - i))) j++;
        var run = j - i + 1;
        var end = j + 1 < stops.length ? stops[j + 1].scroll : CAP;
        var step = (end - floor) / (run + 1);
        for (var k = 0; k < run; k++) stops[i + k].scroll = floor + step * (k + 1);
        i = j;
      }

      /* Scroll maps straight onto lap distance, one for one, so the car holds
         the same speed the whole way down the page. That only works if each
         marker sits where its section's share of the scroll puts it, so the
         markers are moved onto the path here rather than being fixed to
         corners in the markup: a section worth a fifth of the page gets a
         fifth of the lap, and the car is still exactly on a marker when its
         section reaches the top of the viewport. */
      stops.forEach(function (s) {
        s.f = s.scroll;
        var pt = at(total * s.f);
        s.dot.setAttribute('cx', n2(pt.x));
        s.dot.setAttribute('cy', n2(pt.y));
      });

      // The band's boards are the same markers standing up beside the track,
      // so they are placed from the same shares of the scroll.
      if (view) {
        view.setBoards(stops.map(function (s) {
          return { name: s.name, f: s.f };
        }));
      }
    }

    function render() {
      if (!ready) return;
      var p = Math.min(1, Math.max(0, window.scrollY / maxScroll));
      // One lap per page, at a constant rate: see measure(). The exception is
      // the run out of a finished lap, which drives the car itself for a
      // moment while the page has already jumped: see the Next chip.
      var f = p;
      if (lapRun) {
        var k = (performance.now() - lapRun.t0) / lapRun.ms;
        if (k >= 1) {
          lapRun = null;
        } else {
          // Ease out, so it leaves the line at speed and settles on the
          // corner rather than stopping dead.
          f = lapRun.from + (lapRun.to - lapRun.from) * (1 - Math.pow(1 - k, 3));
          p = f;
          schedule();
        }
      }

      var d = total * f;

      if (view) {
        /* The band draws the road, the car and the boards itself, from the
           lap fraction alone. It asks for another frame while the car's body
           lean is still settling, the way headingAt() does below for the
           strip's turn. */
        if (view.frame(f)) schedule();
      } else {
        // A dash of length L starting at distance a along the path. On a
        // closed lap the gap is the rest of the loop, so the dash wraps at the
        // seam. On an open one the gap is made long enough that the pattern
        // cannot repeat back onto the track.
        var lit = WIN_BACK + WIN_AHEAD;
        var gap = closed ? total - lit : total * 2;
        win.style.strokeDasharray = lit + ' ' + gap;
        win.style.strokeDashoffset = WIN_BACK - d;
        // Accent is the road already driven: it starts at the line and grows
        // behind the car as the lap is run, so the lap fills in rather than
        // dragging a tail of its own length around. Nothing ahead of the car is
        // lit, and nothing is lit at the start that has not been driven.
        var driven = Math.min(total, d);
        line.style.strokeDasharray = driven + ' ' + (closed ? total - driven : total * 2);
        line.style.strokeDashoffset = 0;

        // The car is fixed at the origin pointing up the screen, so the world
        // carries the inverse: put the current point at the origin, then turn
        // its tangent to face up.
        var a = at(d);
        world.setAttribute('transform',
          'rotate(' + (-90 - headingAt(d)).toFixed(2) + ') ' +
          'translate(' + (-a.x).toFixed(2) + ' ' + (-a.y).toFixed(2) + ')');

        // Kerbs and barriers belong to the road they sit beside, so they dim
        // with it once their corner is out of the lit window. Only the ones
        // that change are touched, so a frame usually writes nothing here.
        for (var r = 0; r < runs.length; r++) {
          var far = !inWindow(runs[r].from, runs[r].to, d);
          if (far === runs[r].far) continue;
          runs[r].far = far;
          if (far) runs[r].g.setAttribute('data-far', 'true');
          else runs[r].g.removeAttribute('data-far');
        }
      }

      var idx = 0;
      for (var i = 0; i < stops.length; i++) if (p >= stops[i].scroll - 0.0005) idx = i;
      // Crossing the line completes a lap, so start/finish takes the
      // highlight back off the last corner. An out lap has nowhere to go
      // back to, so the last corner keeps it.
      if (closed && f > 0.99) idx = 0;
      if (idx !== currentIndex) {
        currentIndex = idx;
        stops.forEach(function (s, i) {
          if (i === idx) s.dot.setAttribute('data-current', 'true');
          else s.dot.removeAttribute('data-current');
        });
        if (!hovering) { label.textContent = stops[idx].name; freshen(label); }
      }

      // The chip names where you are going, so past the line on a lap it
      // points at the first corner of the next one rather than back at
      // start/finish. An out lap runs out of corners instead, and what is
      // left ahead is the flag.
      var nxt = idx + 1;
      if (nxt >= stops.length) nxt = closed ? 0 : FINISH;
      if (nxt !== nextIndex) {
        nextIndex = nxt;
        nextName.textContent = nxt === FINISH ? 'Finish' : stops[nxt].name;
        freshen(nextName);
      }
    }

    /* Heading, smoothed twice over.

       The tangent is measured as a chord across SAMPLE units either side of
       the point rather than forward from it. A forward-only chord lags the
       corner and shakes on the tight arcs, where the path curves inside its
       own sample. The chord is then eased toward with a time constant, which
       takes the step out of the two places the raw tangent jumps: the join
       between two path segments, and the moment scroll stops mid-arc.

       The ease is time-based, not a fixed fraction per frame. A fraction per
       frame makes the turn take longer on a throttled tab, which is exactly
       where the page is when it is not the front window.

       Easing an angle needs the target unwrapped first, or a turn through
       +/-180 runs the long way round: 179 to -179 is two degrees of road and
       358 degrees of spin. */
    var SAMPLE = 6;
    var TAU = 90;     // ms to cover about two thirds of the remaining angle
    var SNAP = 45;    // degrees; past this it is a jump, not a corner
    var last = 0;

    function headingAt(d) {
      var b = at(d + SAMPLE);
      var c = at(d - SAMPLE);
      var target = Math.atan2(b.y - c.y, b.x - c.x) * 180 / Math.PI;
      var now = performance.now();
      var dt = Math.min(100, now - last);
      last = now;
      if (heading === null) { heading = target; return heading; }

      while (target - heading > 180) target -= 360;
      while (target - heading < -180) target += 360;
      var delta = target - heading;
      // Anchor clicks, a resize and the load remeasure all move the lap much
      // further than a corner does. Easing those spins the world for a second
      // before it catches up, so take them in one step.
      if (Math.abs(delta) > SNAP) { heading = target; return heading; }
      // Settled. Land exactly on the target so the strip is not left a
      // hundredth of a degree short, asking for frames forever.
      if (Math.abs(delta) < 0.02) { heading = target; return heading; }
      heading += delta * (1 - Math.exp(-dt / TAU));
      // Unwrapping is cumulative, so a heading left to run would drift a full
      // turn per lap and keep going. The rotation is modular, so fold it back.
      if (heading > 180) heading -= 360;
      else if (heading < -180) heading += 360;
      // Still turning, so keep the frames coming: scroll has stopped firing
      // events by now and nothing else would ask for one.
      schedule();
      return heading;
    }

    var frame = 0;
    function schedule() {
      if (frame) return;
      frame = requestAnimationFrame(function () { frame = 0; render(); });
    }

    dots.forEach(function (dot) {
      dot.addEventListener('mouseenter', function () {
        hovering = dot;
        label.textContent = dot.dataset.name;
      });
      dot.addEventListener('mouseleave', function () {
        hovering = null;
        if (currentIndex > -1) label.textContent = stops[currentIndex].name;
      });
      dot.addEventListener('click', function () {
        var el = document.querySelector(dot.dataset.target);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });

    next.addEventListener('click', function () {
      // Past the last corner of an out lap there is no section left to jump
      // to, only the run to the flag at the foot of the page.
      if (nextIndex === FINISH) {
        window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' });
        return;
      }
      var s = stops[nextIndex === null ? 1 % stops.length : nextIndex];
      var el = s && document.querySelector(s.dot.dataset.target);
      if (!el) return;
      // The chip only ever points forward, so a target above the current
      // position is the next lap starting rather than a jump back up this
      // one. Scrolling there smoothly would run the car round the circuit
      // backwards and unpaint the trail behind it. The lap is over, so take
      // it in one step instead: the trail clears and the next lap starts
      // from the line.
      var top = el.getBoundingClientRect().top + window.scrollY - 80;
      if (top >= window.scrollY) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      /* The chip only ever points forward, so a target above the current
         position is the next lap starting rather than a jump back up this
         one. Scrolling there smoothly would run the car round the circuit
         backwards and unpaint the trail behind it.

         So the page goes in one step, instantly, and the car carries on
         forward instead: over the line, trail cleared, and on round to the
         corner the chip named, the same as driving there. 'instant' rather
         than 'auto' because the page sets scroll-behavior: smooth and 'auto'
         defers to it. */
      window.scrollTo({ top: top, behavior: 'instant' });
      lapRun = { from: 0, to: Math.min(1, Math.max(0, top / maxScroll)), t0: performance.now(), ms: 1100 };
      schedule();
    });

    function start() {
      if (ready) return;
      if (!build()) return;
      ready = true;
      measure();
      render();
      root.setAttribute('data-ready', 'true');
      if (view) view.el.setAttribute('data-ready', 'true');
    }

    window.addEventListener('scroll', schedule, { passive: true });

    // Touching the page during the run out hands the car back to the scroll,
    // rather than leaving it driving somewhere the page no longer is.
    ['wheel', 'touchstart', 'keydown'].forEach(function (ev) {
      window.addEventListener(ev, function () { lapRun = null; }, { passive: true });
    });

    var resizeTimer;
    function remeasure() {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        if (!ready) { start(); return; }
        measure();
        currentIndex = -1;
        render();
      }, 150);
    }

    window.addEventListener('resize', remeasure);

    // Lazy images load as you scroll and change the page height under the
    // mapping, which leaves the lap running behind the sections. Barely
    // showed on the old minimap, obvious now the view is zoomed in.
    if (window.ResizeObserver) new ResizeObserver(remeasure).observe(document.body);

    // Images and the intro animation both change the page height, so measure
    // again once everything has settled.
    window.addEventListener('load', function () {
      if (!ready) start();
      setTimeout(function () { if (ready) { measure(); currentIndex = -1; render(); } }, 400);
    });

    start();
  }

  /* ------------------------------- out laps ------------------------------
     A project page carries two to ten <h2> headings, no section ids and no
     circuit of its own, so a hand-drawn track per page does not scale. The
     track is generated instead: a corner per heading, with road between, so a
     two-heading page still gets a shape worth looking at.

     Open, not closed. A project page is a detour off the circuit, so it gets
     an out lap: pit exit to the flag, in its own colour, and the car never
     comes back round to where it started. */

  // The shape is stable for a given page: the same title always seeds the
  // same track, so a reload is the same circuit rather than a new one.
  function seedOf(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function randomFrom(seed) {
    var s = seed || 1;
    return function () {
      s ^= s << 13; s >>>= 0;
      s ^= s >>> 17;
      s ^= s << 5; s >>>= 0;
      return s / 4294967296;
    };
  }

  /* The shape of an out lap.

     Built the way a circuit is described, as a run of sections rather than a
     set of points: a straight, a fast sweep, a hairpin, a chicane. Rounding
     the corners of a random polyline gave every corner the same character,
     and on a long page that was a row of sharp kinks one after another. Here
     a section carries its own radii and turn, so a hairpin is tight because
     it is a hairpin and a sweep is open because it is a sweep, and the mix
     is chosen by rule rather than left to chance.

     Every heading gets one marked section, its corner, and the road between
     two of them is a straight or a long sweep, so the busy parts of the lap
     always have some quiet road either side. */

  var DEG = Math.PI / 180;

  // Track units per leg, two legs to a heading. The window is 92 units tall,
  // so about this much road per section puts a corner or two in sight at a
  // time. A fixed total length instead would cram a ten-heading page into a
  // slalom and stretch a two-heading one into two straights.
  var LEG = 54;

  function span(rand, lo, hi) { return lo + rand() * (hi - lo); }

  /* The marked sections. Each is a list of pieces in the car's own terms: {s}
     is a straight of that length, {r, t} an arc of radius r turning through t
     radians, positive to the right. `apex` is the piece whose middle takes
     the heading's dot. Radius and angle are drawn from a range for each kind,
     so two medium corners are still two different corners. Nothing is tighter
     than R12, which on a road 5.2 wide is a corner and not a kink.

     Busy kinds are the ones that are slow or change direction quickly, and
     the rules below keep them apart. */
  var CORNERS = {
    // A plain corner, the backbone of most circuits.
    medium: { weight: 3, busy: false, build: function (rand) {
      return { pieces: [{ r: span(rand, 22, 32), t: span(rand, 65, 105) * DEG }], apex: 0 };
    } },
    // Open and quick, at a radius that barely earns a kerb.
    fast: { weight: 2.5, busy: false, build: function (rand) {
      return { pieces: [{ r: span(rand, 36, 50), t: span(rand, 50, 85) * DEG }], apex: 0 };
    } },
    // Two apexes the same way with a short run between, one long corner
    // taken in two bites. The dot goes on the run between them.
    double: { weight: 2, busy: false, build: function (rand) {
      var r = span(rand, 24, 32);
      return { pieces: [
        { r: r, t: span(rand, 40, 60) * DEG },
        { s: span(rand, 8, 16) },
        { r: r * span(rand, 0.8, 1.2), t: span(rand, 40, 65) * DEG }
      ], apex: 1 };
    } },
    // Three linked bends, each opening straight into the next, with the
    // middle one the biggest so the whole thing leaves roughly the way it
    // came in.
    esses: { weight: 1.6, busy: true, build: function (rand) {
      return { pieces: [
        { r: span(rand, 26, 36), t: span(rand, 35, 55) * DEG },
        { r: span(rand, 26, 36), t: -span(rand, 60, 85) * DEG },
        { r: span(rand, 26, 36), t: span(rand, 35, 55) * DEG }
      ], apex: 1 };
    } },
    // A quick flick each way. The tightest radius after a hairpin, but a
    // small turn, so it reads as a chicane rather than two hairpins.
    chicane: { weight: 1.5, busy: true, build: function (rand) {
      var a = span(rand, 35, 50);
      return { pieces: [
        { r: span(rand, 14, 20), t: a * DEG },
        { s: span(rand, 3, 7) },
        { r: span(rand, 14, 20), t: -a * span(rand, 0.85, 1.15) * DEG }
      ], apex: 1 };
    } },
    // The one properly slow corner on the lap, which is what makes it worth
    // having: two of them in a row is a car park, not a circuit.
    hairpin: { weight: 2.2, busy: true, build: function (rand) {
      return { pieces: [{ r: span(rand, 12, 16), t: span(rand, 150, 175) * DEG }], apex: 0 };
    } }
  };

  // The road between two marked sections, which carries no dot of its own.
  var LINKS = {
    straight: function (rand) { return { pieces: [{ s: span(rand, 36, 70) }] }; },
    // A long, gentle bend with a little straight either end of it, so it
    // never runs straight into the corner after it.
    sweep: function (rand) {
      return { pieces: [
        { s: span(rand, 8, 18) },
        { r: span(rand, 70, 120), t: span(rand, 20, 40) * DEG },
        { s: span(rand, 8, 18) }
      ] };
    }
  };

  /* The variety rules, which are what stop a long page coming out as the same
     corner ten times. No kind follows itself. No kind takes more than about
     three in ten of the corners. Two busy kinds are never back to back. A
     page gets one hairpin, or two at least four corners apart once it has
     six or more headings. Inside those limits, kinds are drawn by weight. */
  function pickKinds(n, rand) {
    var names = Object.keys(CORNERS), out = [], used = {};
    var cap = Math.max(1, Math.round(n * 0.3));
    var pins = n >= 6 ? 2 : 1;
    for (var i = 0; i < n; i++) {
      var prev = out[i - 1], lastPin = out.lastIndexOf('hairpin');
      var ok = [], sum = 0;
      names.forEach(function (k) {
        var c = CORNERS[k];
        if (k === prev) return;
        if ((used[k] || 0) >= (k === 'hairpin' ? pins : cap)) return;
        if (prev && c.busy && CORNERS[prev].busy) return;
        if (k === 'hairpin' && lastPin > -1 && i - lastPin < 4) return;
        ok.push(k);
        sum += c.weight;
      });
      // The caps leave room for every kind of page. Should the rules ever
      // leave nothing, a plain corner is the answer.
      var pick = 'medium', x = rand() * sum;
      for (var j = 0; j < ok.length; j++) {
        x -= CORNERS[ok[j]].weight;
        if (x < 0) { pick = ok[j]; break; }
      }
      out.push(pick);
      used[pick] = (used[pick] || 0) + 1;
    }
    return out;
  }

  // What follows a marked section. A busy one always leads onto a straight,
  // the way a hairpin opens onto one, and two sweeps never run together.
  // Otherwise it is mostly a sweep.
  function linkAfter(kind, last, rand) {
    if (kind && CORNERS[kind].busy) return 'straight';
    if (last === 'sweep') return 'straight';
    return rand() < 0.65 ? 'sweep' : 'straight';
  }

  function n2(v) { return (Math.round(v * 100) / 100).toString(); }

  var STEP = 1.5;      // sampling step for the clearance check, track units
  var CLEAR = 18;      // the least gap between two stretches of road
  var APART = 45;      // that far along the lap, two points are two stretches
  var RUN_IN = 18;     // the 3D view's road past each end of the path,
  var RUN_OUT = 20;    // which has to clear the lap as well

  /* One attempt at a lap: the kinds, then the pieces, then which way each
     section turns.

     A section's direction is a free choice, since every kind can be taken
     either way. The heading is held near one axis, up the page or back down
     it after a hairpin, so the lap goes somewhere and does not spiral in on
     itself: most sections turn back toward the axis, the odd one away from
     it, and none turns the car round more than about three quarters of a
     circle from where it started. */
  function layout(n, rand) {
    var kinds = pickKinds(n, rand);
    var secs = [{ pieces: [{ s: span(rand, 24, 34) }] }];
    var last = null;
    kinds.forEach(function (k, i) {
      last = linkAfter(kinds[i - 1], last, rand);
      var road = LINKS[last](rand);
      road.link = last;
      secs.push(road);
      var c = CORNERS[k].build(rand);
      c.mark = true;
      secs.push(c);
    });
    secs.push({ pieces: [{ s: span(rand, 40, 60) }] });

    // A lap of any length has one straight that is the long one, which is
    // what the rest of it is measured against.
    var straights = secs.filter(function (sec) { return sec.link === 'straight'; });
    if (n >= 4 && straights.length) {
      straights[Math.floor(rand() * straights.length)].pieces[0].s = span(rand, 90, 130);
    }

    var theta = 0;
    var curl = (rand() < 0.5 ? 1 : -1) * span(rand, 90, 200) * DEG;
    secs.forEach(function (sec, i) {
      var net = 0;
      sec.pieces.forEach(function (p) { if (p.t) net += p.t; });
      var aim = curl * i / (secs.length - 1);
      var axis = aim + Math.round((theta - aim) / Math.PI) * Math.PI;
      var back = Math.abs(theta + net - axis) <= Math.abs(theta - net - axis) ? 1 : -1;
      var way = rand() < 0.75 ? back : -back;
      if (Math.abs(theta + way * net) > 270 * DEG) way = -way;
      if (way < 0) sec.pieces.forEach(function (p) { if (p.t) p.t = -p.t; });
      theta += way * net;
    });

    // Straights take up the slack, so every page gets about LEG of road per
    // leg whatever mix of corners it drew.
    var arcs = 0, flat = 0;
    secs.forEach(function (sec) {
      sec.pieces.forEach(function (p) {
        if (p.t) arcs += Math.abs(p.t) * p.r; else flat += p.s;
      });
    });
    var k = Math.min(1.6, Math.max(0.7, ((2 * n + 2) * LEG - arcs) / flat));
    secs.forEach(function (sec) {
      sec.pieces.forEach(function (p) { if (!p.t) p.s *= k; });
    });
    var lap = trace(secs);
    lap.kinds = kinds;
    return lap;
  }

  /* Drives the pieces from the pit exit, up the page, into path data. Each
     arc is written as two halves, so a turn near 180 degrees never leaves the
     renderer to guess which way round it goes. Also returns the apex of each
     marked section, where its dot belongs, and the least gap between any two
     stretches of road that are not the same stretch. */
  function trace(secs) {
    var x = 0, y = 0, a = -Math.PI / 2;
    var d = 'M 0 0', apex = [];
    var pts = [], along = [], run = 0, i;
    for (i = Math.ceil(RUN_IN / STEP); i > 0; i--) {
      pts.push({ x: 0, y: i * STEP });
      along.push(-i * STEP);
    }
    pts.push({ x: 0, y: 0 });
    along.push(0);

    secs.forEach(function (sec) {
      sec.pieces.forEach(function (p, j) {
        var mid, steps, k;
        if (!p.t) {
          var ux = Math.cos(a), uy = Math.sin(a);
          steps = Math.max(1, Math.ceil(p.s / STEP));
          for (k = 1; k <= steps; k++) {
            pts.push({ x: x + ux * p.s * k / steps, y: y + uy * p.s * k / steps });
            along.push(run + p.s * k / steps);
          }
          mid = { x: x + ux * p.s / 2, y: y + uy * p.s / 2 };
          x += ux * p.s; y += uy * p.s; run += p.s;
          d += ' L ' + n2(x) + ' ' + n2(y);
        } else {
          // The centre is off to the inside, a radius square to the heading.
          var side = p.t > 0 ? 1 : -1, r = p.r;
          var cx = x - Math.sin(a) * r * side, cy = y + Math.cos(a) * r * side;
          var on = function (h) {
            return { x: cx + Math.sin(h) * r * side, y: cy - Math.cos(h) * r * side };
          };
          var len = Math.abs(p.t) * r;
          steps = Math.max(2, Math.ceil(len / STEP));
          for (k = 1; k <= steps; k++) {
            pts.push(on(a + p.t * k / steps));
            along.push(run + len * k / steps);
          }
          mid = on(a + p.t / 2);
          var end = on(a + p.t), sw = side > 0 ? ' 1 ' : ' 0 ';
          d += ' A ' + n2(r) + ' ' + n2(r) + ' 0 0' + sw + n2(mid.x) + ' ' + n2(mid.y) +
               ' A ' + n2(r) + ' ' + n2(r) + ' 0 0' + sw + n2(end.x) + ' ' + n2(end.y);
          a += p.t; x = end.x; y = end.y; run += len;
        }
        if (sec.mark && j === sec.apex) apex.push(mid);
      });
    });

    for (i = 1; i <= Math.ceil(RUN_OUT / STEP); i++) {
      pts.push({ x: x + Math.cos(a) * i * STEP, y: y + Math.sin(a) * i * STEP });
      along.push(run + i * STEP);
    }

    var gap = Infinity;
    for (i = 0; i < pts.length; i++) {
      for (var m = i + 1; m < pts.length; m++) {
        if (along[m] - along[i] < APART) continue;
        var g = Math.hypot(pts[m].x - pts[i].x, pts[m].y - pts[i].y);
        if (g < gap) gap = g;
      }
    }
    return { d: d, apex: apex, gap: gap };
  }

  // Laps are drawn until one keeps its distance from itself. The draws come
  // off the page's own seeded stream, so the lap that passes is the same one
  // every load. If none does, which no page has needed, the roomiest is used.
  function generate(n, rand) {
    var best = null;
    for (var tries = 0; tries < 60; tries++) {
      var lap = layout(n, rand);
      if (lap.gap >= CLEAR) return lap;
      if (!best || lap.gap > best.gap) best = lap;
    }
    return best;
  }

  function esc(s) {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function buildOutLap() {
    var main = document.getElementById('main') || document.querySelector('main');
    if (!main) return;
    var heads = Array.prototype.slice.call(main.querySelectorAll('h2'));
    if (heads.length < 2) return;

    var rand = randomFrom(seedOf(document.title));
    var track = generate(heads.length, rand);

    // One marked section per heading, in order, so the nth apex is the nth
    // heading's corner. The pit exit is where the path starts.
    var marks = [{
      x: 0, y: 0,
      name: 'Pit exit',
      target: '#' + (main.id || 'main')
    }];
    heads.forEach(function (h, i) {
      if (!h.id) h.id = 'out-' + (i + 1);
      var a = track.apex[i];
      marks.push({
        x: a.x, y: a.y,
        name: h.textContent.replace(/\s+/g, ' ').trim(),
        target: '#' + h.id
      });
    });

    var svg =
      '<button class="circuit-next" type="button" tabindex="-1">' +
        '<span class="circuit-next-k">Next</span>' +
        '<span class="circuit-next-v"></span>' +
      '</button>' +
      '<svg class="circuit-map" viewBox="-24 -84 48 120" role="presentation" focusable="false"' +
      ' preserveAspectRatio="xMidYMid meet">' +
        '<g class="circuit-world">' +
          '<path class="circuit-kerb" d="' + track.d + '"/>' +
          '<path class="circuit-window"/>' +
          '<path class="circuit-line"/>' +
          '<g class="circuit-dots">' +
            marks.map(function (m) {
              return '<circle data-target="' + esc(m.target) + '" data-name="' + esc(m.name) +
                     '" cx="' + n2(m.x) + '" cy="' + n2(m.y) + '" r="1.1"/>';
            }).join('') +
          '</g>' +
        '</g>' +
        '<g class="circuit-car" transform="rotate(-90) scale(1.65)">' +
          '<rect class="car-part" x="-1.16" y="-.66" width=".18" height="1.32" rx=".05"/>' +
          '<rect class="car-part" x="-.94" y="-.7" width=".52" height=".3" rx=".09"/>' +
          '<rect class="car-part" x="-.94" y=".4" width=".52" height=".3" rx=".09"/>' +
          '<rect class="car-part" x=".4" y="-.66" width=".4" height=".26" rx=".08"/>' +
          '<rect class="car-part" x=".4" y=".4" width=".4" height=".26" rx=".08"/>' +
          '<rect class="car-part" x=".96" y="-.62" width=".16" height="1.24" rx=".04"/>' +
          '<path class="car-body" d="M 1.02 .11 L .55 .16 L .28 .24 L .05 .3' +
          ' L -.15 .44 L -.78 .44 L -.98 .3 L -.98 -.3 L -.78 -.44 L -.15 -.44' +
          ' L .05 -.3 L .28 -.24 L .55 -.16 L 1.02 -.11 Z"/>' +
          '<rect class="car-glass" x="-.34" y="-.15" width=".3" height=".3" rx=".1"/>' +
          '<circle class="car-glass" cx=".14" cy="0" r=".16"/>' +
        '</g>' +
      '</svg>' +
      '<p class="circuit-label">Pit exit</p>';

    var root = document.createElement('aside');
    root.className = 'circuit';
    root.id = 'circuit';
    root.setAttribute('aria-hidden', 'true');
    root.dataset.mode = 'outlap';
    root.innerHTML = svg;
    document.body.appendChild(root);
    return root;
  }

  var existing = document.getElementById('circuit');
  var strip = existing || buildOutLap();
  if (strip) initCircuit(strip);
})();
