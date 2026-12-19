import Link from "next/link";

const sampleGroupSlug = process.env.DEFAULT_GROUP_SLUG || "default";

function Check() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 12.5l4 4 8-9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function PhoneMock() {
  const tasks = [
    { name: "Replace hall kitchen tap washer", meta: "Maintenance · 1 hr", done: true },
    { name: "Book campsite for Cub camp", meta: "Cubs · due Fri", done: false },
    { name: "Restock first aid kits", meta: "Quartermaster · 30 min", done: false },
  ];
  return (
    <div className="lp-phone" aria-hidden="true">
      <div className="lp-phone-screen">
        <div className="lp-phone-head">
          <span>My tasks</span>
          <span className="lp-chip">1 / 3 done</span>
        </div>
        {tasks.map((task) => (
          <div key={task.name} className={task.done ? "lp-task is-done" : "lp-task"}>
            <span className="lp-tick">{task.done ? <Check /> : null}</span>
            <span className="lp-task-text">
              <b>{task.name}</b>
              <small>{task.meta}</small>
            </span>
          </div>
        ))}
        <div className="lp-phone-sub">Up for grabs near you</div>
        <div className="lp-task lp-task-open">
          <span className="lp-task-text">
            <b>Mow the back paddock</b>
            <small>Matches your skills · 2 hrs</small>
          </span>
          <span className="lp-claim">Pick up</span>
        </div>
        <div className="lp-toast">Nice one! 3 jobs done this week</div>
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <div className="lp">
      <section className="lp-hero">
        <div className="lp-hero-copy">
          <p className="lp-eyebrow">For scout groups, clubs and volunteer teams</p>
          <h1>
            Many hands,
            <br />
            light work.
          </h1>
          <p className="lp-lead">
            Compass turns the endless list of jobs at your hall into small tasks
            the right people can pick up, so it isn&apos;t always the same
            three volunteers doing everything.
          </p>
          <div className="lp-cta">
            <Link href="/sign-up" className="btn btn-accent">
              Get started
            </Link>
            <Link href="/sign-in" className="btn btn-ghost">
              Log in
            </Link>
          </div>
          <p className="lp-fine">
            Works on any phone. Add it to your home screen like an app.
          </p>
        </div>
        <PhoneMock />
      </section>

      <section className="lp-section">
        <h2>How it works</h2>
        <ol className="lp-steps">
          <li>
            <span className="lp-step-num">1</span>
            <h3>Leaders post the jobs</h3>
            <p>
              Big or small: fix a tap, plan a camp, chase a form. Break big jobs
              into steps and tag the skills they need.
            </p>
          </li>
          <li>
            <span className="lp-step-num">2</span>
            <h3>Members pick what suits them</h3>
            <p>
              Everyone sets how much time they have. Compass suggests tasks that
              match their skills, across every group they belong to.
            </p>
          </li>
          <li>
            <span className="lp-step-num">3</span>
            <h3>Everyone sees it move</h3>
            <p>
              Tick it off and it&apos;s done. Leaders see what&apos;s moving,
              what&apos;s stuck and who might need a hand.
            </p>
          </li>
        </ol>
      </section>

      <section className="lp-section lp-qr">
        <div className="lp-qr-card" aria-hidden="true">
          <div className="lp-qr-code">
            {Array.from({ length: 49 }).map((_, i) => (
              <span key={i} className={[0, 1, 2, 5, 6, 7, 8, 12, 13, 14, 16, 18, 21, 24, 26, 28, 30, 33, 34, 35, 36, 40, 41, 42, 43, 44, 46, 48].includes(i) ? "on" : undefined} />
            ))}
          </div>
          <b>Scan me</b>
          <small>See what needs doing, or report a problem</small>
        </div>
        <div>
          <p className="lp-eyebrow">A QR code for the hall wall</p>
          <h2>Spot a problem? Scan, snap a note, done.</h2>
          <p>
            Print your group&apos;s QR code and stick it up. Members scan it to
            jump straight to open tasks. Anyone (parents, hall hirers,
            visitors) can report a fault or share an idea, and a leader
            approves it before it joins the list.
          </p>
        </div>
      </section>

      <section className="lp-section">
        <h2>Built for the way volunteers actually work</h2>
        <div className="lp-grid">
          <div className="lp-card">
            <h3>Skill-matched</h3>
            <p>Electricians see electrical jobs first. Nobody gets asked to do what they can&apos;t.</p>
          </div>
          <div className="lp-card">
            <h3>Time-aware</h3>
            <p>Say how many tasks you can take on. Compass flags it when you&apos;re over-committed.</p>
          </div>
          <div className="lp-card">
            <h3>Every group, one list</h3>
            <p>In a scout group and a footy club? See all your tasks together.</p>
          </div>
          <div className="lp-card">
            <h3>Units and teams</h3>
            <p>Joeys, Cubs, Scouts, the committee: give each team its own bucket of work.</p>
          </div>
          <div className="lp-card">
            <h3>Notices and events</h3>
            <p>Share notices and events with members, and publish the ones families should see.</p>
          </div>
          <div className="lp-card">
            <h3>See who&apos;s pitching in</h3>
            <p>Leaders get a simple view of who&apos;s completing tasks and who has capacity.</p>
          </div>
        </div>
      </section>

      <section className="lp-final">
        <h2>Bring Compass to your group</h2>
        <p>We set up your group&apos;s space, you invite your leaders, post a few jobs and print your QR code.</p>
        <div className="lp-cta lp-cta-center">
          <Link href="/contact" className="btn btn-accent">
            Get in touch
          </Link>
          <Link href={`/groups/${sampleGroupSlug}`} className="btn btn-ghost-dark">
            See a sample group page
          </Link>
        </div>
      </section>

      <footer className="lp-footer">
        <span>© Compass Organiser</span>
        <nav>
          <Link href="/about">About</Link>
          <Link href="/contact">Contact</Link>
          <Link href="/sign-in">Log in</Link>
        </nav>
      </footer>
    </div>
  );
}
