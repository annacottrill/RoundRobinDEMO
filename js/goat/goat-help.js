/**
 * Goat Roping help page: how the format works, start-to-finish steps, FAQs and tips.
 * Static content rendered into #goat-help-root. Sections are <details> elements that share a
 * name, so opening one closes the others (like the Round Robin help page).
 */
(function () {
    const D = window.goatDraw;
    const link = (page, text) => `<a href="#${page}" class="font-semibold text-blue-700 underline hover:text-blue-900">${text}</a>`;
    const b = text => `<span class="font-semibold">${text}</span>`;

    function section(id, title, body) {
        return `
            <details id="goat-help-${id}" name="goat-help" class="goat-help-section group mb-4 border border-gray-300 rounded-lg overflow-hidden">
                <summary class="list-none [&::-webkit-details-marker]:hidden cursor-pointer px-4 sm:px-5 py-4 bg-gray-100 hover:bg-gray-200 transition-colors flex items-center justify-between gap-3">
                    <h3 class="text-xl sm:text-2xl font-bold text-gray-800">${title}</h3>
                    <svg class="w-6 h-6 flex-shrink-0 text-gray-600 transition-transform group-open:rotate-180" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path>
                    </svg>
                </summary>
                <div class="p-4 sm:p-5 border-t border-gray-300">${body}</div>
            </details>`;
    }

    function step(n, title, intro, items) {
        return `
            <div class="mb-4 bg-gray-50 rounded-lg p-4 sm:p-5">
                <div class="flex items-start gap-3">
                    <span class="flex-shrink-0 w-8 h-8 rounded-full bg-blue-600 text-white flex items-center justify-center text-lg font-bold">${n}</span>
                    <div class="flex-1 min-w-0">
                        <h4 class="text-lg sm:text-xl font-bold text-gray-800 mb-1">${title}</h4>
                        <p class="text-sm text-gray-600 mb-3">${intro}</p>
                        <ol class="list-decimal pl-5 space-y-1.5 text-sm text-gray-700 bg-white p-3 sm:p-4 rounded border border-gray-200">
                            ${items.map(i => `<li>${i}</li>`).join('')}
                        </ol>
                    </div>
                </div>
            </div>`;
    }

    function faq(question, answer) {
        return `
            <div class="goat-faq bg-gray-50 p-3 rounded">
                <h4 class="font-semibold text-gray-800 mb-1">${question}</h4>
                <p class="text-sm text-gray-700">${answer}</p>
            </div>`;
    }

    function renderHelp() {
        const root = document.getElementById('goat-help-root');
        if (!root) return Promise.resolve();
        const max = D.MAX_ENTRIES;
        const gap = D.MIN_RUNS_BETWEEN;

        const workflow = [
            step(1, 'Add ropers', 'Save everyone once. You choose whether they head or heel when you enter them in an event.', [
                `Open ${link('goat-ropers', 'Manage Ropers')}.`,
                'Type a name and press Add. Repeat for everyone.',
                'Ropers stay saved for future events, so next time you only add new faces.'
            ]),
            step(2, 'Set up the event', 'Name the event, check the penalties, and enter each roper.', [
                `Open ${link('goat-events', 'Entries &amp; Draw')} and fill in the event name and date.`,
                `Penalties start with ${b('One Leg +5 seconds')}. Change it, add more with "+ Add penalty", or remove any you don't use.`,
                `For each roper, choose how many times they ${b('head')} and ${b('heel')}. Up to ${max} in total. Leave both at 0 for anyone not roping.`,
                'Entered ropers turn green so you can see who is in at a glance. A total over 4 turns red.',
                'Use the search box to find someone quickly, or add a new roper right there with the "New roper name" box.'
            ]),
            step(3, 'Draw teams', 'The app pairs headers with heelers at random and sets the Round 1 order.', [
                `Press ${b('Draw teams')}. If anything needs fixing, a list tells you what before any teams are drawn.`,
                `Check the teams. If the sides were uneven, some teams show an ${b('Extra draw')} badge.`,
                `Need to change who's in? Press ${b('Edit entries')}, make your changes, then ${b('Save and redraw teams')}. Or press ${b('Redraw')} for new teams from the same entries.`,
                'Both are only available until the first run is recorded.'
            ]),
            step(4, 'Record Round 1', 'Everyone ropes Round 1 in the drawn order.', [
                `Press ${b('Record runs')} (or open ${link('goat-record', 'Record Runs')} and pick the event).`,
                `For each run, type the raw time, tick any penalties, then press ${b('Record')}. Press ${b('No Time')} if they didn't catch.`,
                'The line under the time box shows the final time with penalties before you save.'
            ]),
            step(5, 'Round 2', 'Only teams that caught in Round 1 rope again.', [
                `When every Round 1 run is recorded, press ${b('Start Round 2')}.`,
                'Teams rope in the same order as Round 1, minus the teams that didn\'t catch.',
                'Each card shows the round time and the total on 2.'
            ]),
            step(6, 'The short go', 'Teams that caught in both rounds rope the short go, slowest total first and the leader last.', [
                `Press ${b('Start Short Go')} when Round 2 is done.`,
                `After the first catch, the bar at the top shows the leader and the ${b('short go time to beat')} for the team up next.`,
                'While you type a time, the card says whether that run would take the lead.'
            ]),
            step(7, 'Results', 'Fastest total on 3 wins.', [
                `Open ${link('goat-results', 'View Results')} to see the top 10. Every other team is listed under "Other teams".`,
                'Extra draws are listed at the bottom in case they owe a fee.',
                `Press ${b('Export CSV')} to save a spreadsheet of every team.`
            ])
        ].join('');

        const faqs = [
            faq(`How many times can someone enter?`,
                `Up to ${max} times, split however they like between heading and heeling. For example 2 and 2, 4 and 0, or 1 and 3.`),
            faq(`Can someone be on a team with themselves?`,
                `No. If a roper both heads and heels, the draw never pairs them with themselves. No team (same header and heeler) is drawn twice either.`),
            faq(`Why does it say someone can only head (or heel) fewer times?`,
                `Every team has to be a different pair. If Cody is heading 3 times but only 2 other people are heeling, there are only 2 different teams Cody can be on, so Cody can head 2 times at most. Add another heeler or lower Cody's count.`),
            faq(`What's an extra draw?`,
                `When there are more heading entries than heeling entries (or the other way round), the short side is drawn again at random to make up the teams. Everyone on that side has the same chance, no matter how many times they entered. Those teams are marked ${b('Extra draw')}, and Results lists them in case they owe a fee for the extra go.`),
            faq(`How is the Round 1 order set?`,
                `It's random, but it tries to give each roper about ${gap} runs between their goes so nobody has to rush back in. Nobody ropes back to back unless there are too few teams to avoid it.`),
            faq(`Can I change the entries after drawing teams?`,
                `Yes, until the first run is recorded. Use ${b('Edit entries')} or ${b('Redraw')} under the drawn teams. After a run is recorded the draw is locked so recorded times aren't lost.`),
            faq(`Who ropes in Round 2 and the short go?`,
                `Teams that catch in Round 1 rope Round 2, in the same order as Round 1. Teams that catch in both rounds rope the short go, slowest total on 2 first and the leader last.`),
            faq(`What is the "short go time to beat"?`,
                `It's the short go time (after penalties) the team up next needs to take 1st place. Anything faster takes the lead, and the exact time ties. It shows once the first short go team has caught.`),
            faq(`How do penalties work?`,
                `Each penalty adds seconds to that run's time. Tick the penalty on the run card when you record the time. The event starts with One Leg +5 seconds, and you can add, change or remove penalties when you set up the event.`),
            faq(`I recorded the wrong time. Can I fix it?`,
                `Yes. Press ${b('Edit')} on the run card, fix the time or penalties, and press Save. Once the next round has started you can still fix times, but you can't switch a run between a catch and a no time, because that would change who moved on.`),
            faq(`How are the results ranked?`,
                `Teams that caught all 3 come first, ranked by lowest total time. Then teams that caught 2, then 1. Teams with the same total share a place, so a tie for 10th shows every tied team.`),
            faq(`Where is my data saved?`,
                `On this device, in this browser only. It doesn't sync to other phones or computers. Use ${b('Export CSV')} on Results to keep a copy of each event.`),
            faq(`What does "Clear All Data" do in Goat Roping?`,
                `It deletes your Goat Roping ropers and events only. Round Robin data isn't touched.`),
            faq(`How do I switch between Round Robin and Goat Roping?`,
                `Use the Round Robin / Goat Roping switch at the top of the page. Each one keeps its own ropers and events.`)
        ].join('');

        const tips = [
            'Add all your ropers before the event starts so check-in is just choosing counts.',
            'Scan the green rows before you draw to make sure everyone who paid is entered.',
            'Record each run as soon as it\'s done. The page saves as you go.',
            'Read the short go time to beat out to the crowd. It keeps everyone watching!',
            'Export the CSV at the end of every event and keep it somewhere safe.',
            'The app works on phones and tablets, so you can run it from the arena.'
        ].map(t => `<li class="flex gap-2"><span aria-hidden="true">•</span><span>${t}</span></li>`).join('');

        root.innerHTML = `
            <div class="bg-white rounded-lg shadow-md p-4 sm:p-6 mb-6">
                <h2 class="text-2xl sm:text-3xl font-bold text-gray-800 mb-2">How to Use Goat Roping</h2>
                <p class="text-gray-600 mb-6">A guide to running a goat roping from entries to payout.</p>

                <div class="bg-blue-50 border-l-4 border-blue-500 p-4 mb-6">
                    <h3 class="font-bold text-lg mb-2 text-blue-900">How does the format work?</h3>
                    <p class="text-gray-700 text-sm sm:text-base">
                        Ropers enter up to ${max} times as a header, a heeler, or both, and teams are drawn at random.
                        Everyone ropes Round 1. Teams that catch rope Round 2, and teams that catch both rope the short go.
                        The team with the lowest total time on 3 wins.
                    </p>
                </div>

                ${section('workflow', 'Start to Finish', workflow)}
                ${section('faqs', 'Frequently Asked Questions', `<div class="space-y-3">${faqs}</div>`)}
                ${section('tips', 'Tips', `<ul class="space-y-2 text-sm text-gray-700">${tips}</ul>`)}
            </div>`;
        return Promise.resolve();
    }

    window.addEventListener('pageload', e => {
        if (e.detail.page === 'goat-help') renderHelp();
    });

    window.goatHelp = { renderHelp };
})();
