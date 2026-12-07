/**
 * Manuscript Splitter: prepares journal submission files from one .docx, entirely in the browser.
 * Depends on vendor/jszip.min.js. No file is uploaded anywhere.
 */
(() => {
'use strict';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ─────────────────────────────────────────────────────────────────────────────
// Sections
// ─────────────────────────────────────────────────────────────────────────────
const SECTIONS = [
    { key: 'title', label: 'Title', group: 'front' },
    { key: 'authors', label: 'Authors', group: 'front' },
    { key: 'affiliations', label: 'Affiliations & contact', group: 'front' },
    { key: 'highlights', label: 'Highlights', group: 'front' },
    { key: 'abstract', label: 'Abstract', group: 'main' },
    { key: 'keywords', label: 'Keywords', group: 'main' },
    { key: 'intro', label: 'Introduction', group: 'main' },
    { key: 'methods', label: 'Methods', group: 'main' },
    { key: 'results', label: 'Results', group: 'main' },
    { key: 'discussion', label: 'Discussion', group: 'main' },
    { key: 'conclusions', label: 'Conclusions', group: 'main' },
    { key: 'ack', label: 'Acknowledgements', group: 'statements' },
    { key: 'funding', label: 'Funding', group: 'statements' },
    { key: 'auth_contrib', label: 'Author contributions', group: 'statements' },
    { key: 'conflict', label: 'Competing interests', group: 'statements' },
    { key: 'data_avail', label: 'Data availability', group: 'statements' },
    { key: 'references', label: 'References', group: 'back' },
    { key: 'tables', label: 'Tables', group: 'back' },
    { key: 'fig_captions', label: 'Figure captions', group: 'back' },
    { key: 'supplementary', label: 'Supplementary material', group: 'supp' },
    { key: 'other', label: 'Other', group: 'front' },
];
const LABEL = Object.fromEntries(SECTIONS.map(s => [s.key, s.label]));
const MAIN_TEXT = ['intro', 'methods', 'results', 'discussion', 'conclusions'];

const NUM = String.raw`^(?:\d+(?:\.\d+)*\.?\s*|[IVX]+\.\s*)?`;
const H = (body, inline = false) => new RegExp(NUM + body + (inline ? String.raw`(?:\s*[:.—–-]\s*\S.*)?$` : String.raw`\s*:?\s*$`), 'i');
const PATTERNS = [
    { key: 'highlights', re: H(String.raw`(?:highlights|graphical\s+abstract|key\s+points)`) },
    { key: 'abstract', re: H(String.raw`(?:abstract|summary)`, true), inline: true },
    { key: 'keywords', re: H(String.raw`key[\s-]?words?`, true), inline: true },
    { key: 'intro', re: H(String.raw`(?:introduction|background)`) },
    { key: 'methods', re: H(String.raw`(?:materials?\s*(?:and|&)\s*methods?|methods?|methodology|study\s+area\s+and\s+methods|experimental(?:\s+design)?)`) },
    { key: 'discussion', re: H(String.raw`(?:results?\s*(?:and|&)\s*discussion|discussion)`) },
    { key: 'results', re: H(String.raw`results?`) },
    { key: 'conclusions', re: H(String.raw`(?:conclusions?|concluding\s+remarks?|implications)`) },
    { key: 'data_avail', re: H(String.raw`(?:data\s+(?:and\s+code\s+)?availability(?:\s+statement)?|data\s+accessibility(?:\s+statement)?|open\s+research)`, true), inline: true },
    { key: 'conflict', re: H(String.raw`(?:conflicts?\s+of\s+interests?|competing\s+interests?|declaration\s+of\s+(?:competing\s+)?interests?|disclosure)`, true), inline: true },
    { key: 'auth_contrib', re: H(String.raw`(?:author(?:s['’]?)?\s+contributions?|credit\s+author(?:ship)?\s+(?:contribution\s+)?statement|contributions)`, true), inline: true },
    { key: 'funding', re: H(String.raw`(?:funding(?:\s+(?:information|statement|sources?))?|financial\s+support)`, true), inline: true },
    { key: 'ack', re: H(String.raw`acknowledge?ments?`, true), inline: true },
    { key: 'references', re: H(String.raw`(?:references?(?:\s+cited)?|literature\s+cited|bibliography|cited\s+literature)`) },
    { key: 'tables', re: H(String.raw`(?:tables|list\s+of\s+tables)`) },
    { key: 'fig_captions', re: H(String.raw`(?:figures?(?:\s+(?:captions?|legends?))?|figure\s+captions?|list\s+of\s+figures|captions?)`) },
    { key: 'supplementary', re: new RegExp(NUM + String.raw`(?:supplementary|supporting\s+information|appendi(?:x|ces)|online\s+supplement|electronic\s+supplementary)`, 'i') },
];

// ─────────────────────────────────────────────────────────────────────────────
// Output presets
// ─────────────────────────────────────────────────────────────────────────────
const ALL_BUT_SUPP = SECTIONS.map(s => s.key).filter(k => k !== 'supplementary');
const MODES = {
    blind: {
        name: 'Double-blind review', short: '3 files',
        desc: 'Title page with everything that identifies you, a blinded manuscript, and the supplement.',
        files: [
            { id: 'title_page', label: 'Title page', sections: ['title', 'authors', 'affiliations', 'ack', 'funding', 'auth_contrib', 'other'], desc: 'Title, authors, affiliations, acknowledgements, funding, author contributions' },
            { id: 'blinded_manuscript', label: 'Blinded manuscript', sections: ['title', 'highlights', 'abstract', 'keywords', 'intro', 'methods', 'results', 'discussion', 'conclusions', 'conflict', 'data_avail', 'references', 'tables', 'fig_captions'], blind: true, desc: 'No names, affiliations or hidden author data' },
            { id: 'supplementary', label: 'Supplementary material', sections: ['supplementary'], desc: 'Appendices and supporting information' },
        ],
    },
    titlepage: {
        name: 'Title page + manuscript', short: '3 files',
        desc: 'A separate title page, the manuscript without author details, and the supplement. Not blinded.',
        files: [
            { id: 'title_page', label: 'Title page', sections: ['title', 'authors', 'affiliations', 'ack', 'other'], desc: 'Title, authors, affiliations, acknowledgements' },
            { id: 'manuscript', label: 'Manuscript', sections: ['title', 'highlights', 'abstract', 'keywords', 'intro', 'methods', 'results', 'discussion', 'conclusions', 'funding', 'auth_contrib', 'conflict', 'data_avail', 'references', 'tables', 'fig_captions'], desc: 'Everything except author details and acknowledgements' },
            { id: 'supplementary', label: 'Supplementary material', sections: ['supplementary'], desc: 'Appendices and supporting information' },
        ],
    },
    standard: {
        name: 'Main + supplement', short: '2 files',
        desc: 'The full manuscript with author details, and the supplementary material as its own file.',
        files: [
            { id: 'manuscript', label: 'Manuscript', sections: ALL_BUT_SUPP, desc: 'Everything except the supplement' },
            { id: 'supplementary', label: 'Supplementary material', sections: ['supplementary'], desc: 'Appendices and supporting information' },
        ],
    },
    full: {
        name: 'Single file', short: '1 file',
        desc: 'Everything in one document, with the formatting options below applied.',
        files: [{ id: 'manuscript', label: 'Complete manuscript', sections: 'all', desc: 'All sections' }],
    },
};

// ─────────────────────────────────────────────────────────────────────────────
// Journal presets (checked against each journal's author guidelines, December 2026)
// null = the guidelines don't ask for it, so the preset uses the neutral default (off / keep in the text)
// ─────────────────────────────────────────────────────────────────────────────
const CHECKED = 'December 2026';
// Word-count rules differ by journal. A spec says which sections count and whether captions,
// references, table text or "N words per figure/table" are included.
const ALL_FRONT = ['title', 'highlights', 'abstract', 'keywords', 'authors', 'affiliations'];
const STATEMENTS = ['ack', 'funding', 'auth_contrib', 'conflict', 'data_avail'];
const W_MAIN = { keys: MAIN_TEXT };
const BES_TITLE = ['ack', 'funding', 'auth_contrib', 'conflict', 'data_avail'];
const REABIC_TITLE = ['ack', 'funding', 'auth_contrib', 'conflict'];

// null / missing = the guidelines don't ask for it, so the preset uses the neutral default
const JOURNALS = {
    // ── Invasion biology
    bioinv: {
        group: 'Invasion biology', name: 'Biological Invasions', url: 'https://link.springer.com/journal/10530/submission-guidelines',
        mode: 'titlepage', figures: 'keep',
        limits: { words: { soft: 8000, ...W_MAIN, label: 'Main text (the journal gives ~8,000 as a guide)' }, abstract: [150, 250], keywords: [4, 6] },
        notes: ['A separate title page is required, with the acknowledgements on it.', 'Figures go within the body of the text.'],
    },
    bir: {
        group: 'Invasion biology', name: 'BioInvasions Records', url: 'https://reabic.net/journals/bir/Submission.aspx',
        mode: 'blind', ln: true, figures: 'end', tables: 'end', titleExtra: REABIC_TITLE,
        limits: { keywords: [null, 7] },
        notes: ['Author contributions, ORCIDs, acknowledgements, funding, conflicts of interest, ethics and permits go only on the title page.', 'Tables and figures are embedded after the references.', 'Delete the document owner in the file properties (this tool does it for the blinded file).'],
    },
    mbi: {
        group: 'Invasion biology', name: 'Management of Biological Invasions', url: 'https://reabic.net/journals/mbi/Submission.aspx',
        mode: 'blind', ln: true, ds: false, figures: 'end', tables: 'end', titleExtra: REABIC_TITLE,
        limits: { abstract: [null, 300], keywords: [5, 7] },
        notes: ['Single-spaced, 12-pt Times New Roman, paragraphs separated by a blank line.', 'Running title up to 70 characters on the first page of the manuscript.', 'Author contributions, ORCIDs, acknowledgements, funding and conflicts of interest go only on the title page.'],
    },
    neobiota: {
        group: 'Invasion biology', name: 'NeoBiota', url: 'https://neobiota.pensoft.net/about#Author-Guidelines',
        mode: 'standard', ln: true, ds: true, figures: 'captions', figFiles: true,
        limits: { keywords: [null, 8] },
        notes: ['Single-blind review.', 'Figure legends go immediately after the References; figure titles up to 15 words, legends up to 300.'],
    },
    // ── Ecology
    ecollett: {
        group: 'Ecology', name: 'Ecology Letters', url: 'https://onlinelibrary.wiley.com/page/journal/14610248/homepage/forauthors.html',
        mode: 'standard', ds: true,
        limits: { words: { max: 5000, ...W_MAIN, label: 'Main text, without abstract, acknowledgements, references and legends' }, abstract: [null, 150], keywords: [null, 10], figtab: { max: 6, label: 'figures, tables and text boxes' } },
        notes: ['Title page: authorship statement, data accessibility statement, running title under 45 characters, and the word, reference, figure and table counts.'],
    },
    ecology: {
        group: 'Ecology', name: 'Ecology (ESA)', url: 'https://esajournals.onlinelibrary.wiley.com/hub/journal/19399170/author-guidelines',
        mode: 'standard', ln: true, ds: true, figures: 'grouped', tables: 'end',
        limits: { abstract: [null, 350], keywords: [6, 12] },
        notes: ['Articles are limited to 30 pages (title page to figures), which this tool can’t count.', 'Tables after the References; figure captions grouped before the first figure; each table and figure on its own page.', 'Key words go on the title page, in alphabetical order, separated by semicolons.'],
    },
    ecosphere: {
        group: 'Ecology', name: 'Ecosphere', url: 'https://esajournals.onlinelibrary.wiley.com/hub/journal/21508925/author-guidelines',
        mode: 'standard', ln: true, ds: true, figures: 'grouped', tables: 'end',
        limits: { abstract: [null, 350], keywords: [6, 12] },
        notes: ['No page limit.', 'Tables after the References; figure captions grouped before the figures.'],
    },
    ecography: {
        group: 'Ecology', name: 'Ecography', url: 'https://www.ecography.org/authors/author-guidelines',
        mode: 'blind', ln: true, ds: true, figures: 'keep', tables: 'end',
        limits: { words: { max: 5000, keys: [...MAIN_TEXT], label: 'Introduction through Discussion' }, abstract: [null, 300], figtab: { max: 6, label: 'figures, tables and boxes' } },
        notes: ['Title page goes in a separate file; the manuscript must contain no author information.', 'Captions go in the manuscript; tables on separate pages.'],
    },
    gcb: {
        group: 'Ecology', name: 'Global Change Biology', url: 'https://onlinelibrary.wiley.com/page/journal/13652486/homepage/forauthors.html',
        mode: 'standard', ln: true, ds: true,
        limits: { words: { max: 8000, keys: [...MAIN_TEXT, 'ack'], label: 'Main body including Acknowledgements' }, abstract: [null, 300], keywords: [6, 10] },
        notes: ['Title page needs a running title under 45 characters and the corresponding author’s phone and e-mail.', 'The guidelines page doesn’t say whether review is blinded.'],
    },
    janimecol: {
        group: 'Ecology', name: 'Journal of Animal Ecology', url: 'https://besjournals.onlinelibrary.wiley.com/hub/journal/13652656/author-guidelines',
        mode: 'blind', ln: true, ds: true, titleExtra: BES_TITLE,
        limits: { words: { max: 8500, keys: [...ALL_FRONT, ...MAIN_TEXT, ...STATEMENTS, 'references'], captions: true, label: 'Everything: title page, abstract, text, references and legends' }, abstract: [null, 350], keywords: [null, 8] },
        notes: ['Abstract as simple, factual, numbered statements.', 'Title page (separate file) holds acknowledgements, conflict of interest and author contributions.'],
    },
    jappl: {
        group: 'Ecology', name: 'Journal of Applied Ecology', url: 'https://besjournals.onlinelibrary.wiley.com/hub/journal/13652664/about/author-guidelines',
        mode: 'blind', ln: true, ds: true, titleExtra: BES_TITLE,
        limits: { words: { max: 7000, keys: [...ALL_FRONT, ...MAIN_TEXT, ...STATEMENTS], captions: true, label: 'Everything except references and supporting information' }, abstract: [null, 350], keywords: [null, 8] },
        notes: ['Abstract as numbered statements; the last one headed “Synthesis and applications” or “Policy implications”.', 'Title page (separate file) holds acknowledgements, author contributions, data availability and conflict of interest.'],
    },
    jecol: {
        group: 'Ecology', name: 'Journal of Ecology', url: 'https://besjournals.onlinelibrary.wiley.com/hub/journal/13652745/author-guidelines',
        mode: 'blind', ln: true, ds: true, titleExtra: BES_TITLE,
        limits: { words: { soft: 8000, ...W_MAIN, label: 'Research article (“typically 8000 words”)' }, abstract: [null, 350], keywords: [null, 8] },
        notes: ['Abstract as numbered statements; the last one headed “Synthesis”.', 'Title page (separate file) holds acknowledgements, author contributions, data availability and conflict of interest.'],
    },
    mee: {
        group: 'Ecology', name: 'Methods in Ecology and Evolution', url: 'https://besjournals.onlinelibrary.wiley.com/hub/journal/2041210X/author-guidelines',
        mode: 'blind', ln: true, ds: true, titleExtra: BES_TITLE,
        limits: { words: { max: 8000, keys: [...ALL_FRONT, ...MAIN_TEXT, ...STATEMENTS, 'references'], captions: true, label: 'Research article, 7,000–8,000 including captions, statements and references' }, abstract: [null, 350], keywords: [null, 8] },
        notes: ['Abstract numbered 1–4.', 'Title page (uploaded as “not for review”) holds a running headline up to 45 characters, acknowledgements, data availability, conflict of interest and author contributions.'],
    },
    oikos: {
        group: 'Ecology', name: 'Oikos', url: 'https://www.oikosjournal.org/authors/author-guidelines',
        mode: 'blind', ln: true, ds: true, figures: 'keep', tables: 'end',
        limits: { abstract: [null, 300] },
        notes: ['Title page goes in a separate file; the main text must contain no author information.', 'Captions go in the manuscript; legends double-spaced on separate pages.'],
    },
    // ── Biogeography & macroecology
    ddi: {
        group: 'Biogeography & macroecology', name: 'Diversity and Distributions', url: 'https://onlinelibrary.wiley.com/page/journal/14724642/homepage/forauthors.html',
        mode: 'blind', figures: 'end', tables: 'end',
        limits: { words: { max: 6000, keys: [...MAIN_TEXT, 'ack'], label: 'Introduction to end of Acknowledgements' }, abstract: [null, 300], keywords: [6, 10] },
        notes: ['Abstract structured as Aim, Location, Methods, Results, Main conclusions.', 'The anonymised file needs a running title under 40 characters.', 'The identifying title page also needs a biosketch of 30–100 words.'],
    },
    geb: {
        group: 'Biogeography & macroecology', name: 'Global Ecology and Biogeography', url: 'https://onlinelibrary.wiley.com/page/journal/14668238/homepage/forauthors.html',
        mode: 'blind', ln: true, figures: 'end', tables: 'end',
        limits: { words: { soft: 5000, ...W_MAIN, label: 'Main body (“roughly 5000 words”)' }, abstract: [null, 300], keywords: [6, 10], figtab: { soft: 8, label: 'display pieces (six to eight)' } },
        notes: ['Abstract structured as Aim, Location, Time period, Major taxa studied, Methods, Results, Main conclusions.', 'Blinded file: title, running title under 40 characters, abstract and keywords, text, references, data and code statement, tables, figure legends and figures.', 'The data and code statement must not identify the authors.'],
    },
    jbi: {
        group: 'Biogeography & macroecology', name: 'Journal of Biogeography', url: 'https://onlinelibrary.wiley.com/page/journal/13652699/homepage/forauthors.html',
        mode: 'blind', figures: 'grouped', tables: 'end',
        limits: { words: { max: 6000, ...W_MAIN, label: 'Research Article text' }, abstract: [null, 300], keywords: [6, 10], figtab: { soft: 6, label: 'tables and figures (“up to ~6”)' } },
        notes: ['Abstract structured as Aim, Location, Taxon, Methods, Results, Main conclusions.', 'Running title under 40 characters; title up to 115 characters, no Latin binomials.', 'Tables, then the list of figure legends, then the embedded figures.'],
    },
    // ── Freshwater & aquatic
    aqc: {
        group: 'Freshwater & aquatic', name: 'Aquatic Conservation', url: 'https://onlinelibrary.wiley.com/page/journal/10990755/homepage/forauthors.html',
        mode: 'standard',
        limits: { words: { max: 6000, keys: [...MAIN_TEXT], captions: true, label: 'Main text including Methods and figure/table legends' }, abstract: [null, 250], keywords: [null, 10], figtab: { max: 6, label: 'figures, tables and boxes' } },
        notes: ['Single-blind review.', 'Abstract as a single paragraph; title up to 180 characters.'],
    },
    fwb: {
        group: 'Freshwater & aquatic', name: 'Freshwater Biology', url: 'https://onlinelibrary.wiley.com/page/journal/13652427/homepage/forauthors.html',
        mode: 'standard', figures: 'end', tables: 'end',
        limits: { words: { soft: 9000, keys: [...MAIN_TEXT, 'references'], label: 'Text plus references (preferably not over 9,000)' }, abstract: [null, 500], keywords: [5, 5] },
        notes: ['Summary in short numbered paragraphs.', 'Five keywords, each normally not more than two words.', 'Taken from the author guidelines printed in the journal’s issues: the online page could not be read when this was checked, so confirm there.'],
    },
    hydrobiologia: {
        group: 'Freshwater & aquatic', name: 'Hydrobiologia', url: 'https://www.springer.com/10750/submission-guidelines',
        mode: 'standard',
        limits: { abstract: [150, 200], keywords: [4, 6] },
        notes: ['Abstracts longer than 200 words cannot be uploaded.'],
    },
    // ── Conservation & environment
    biocon: {
        group: 'Conservation & environment', name: 'Biological Conservation', url: 'https://www.sciencedirect.com/journal/biological-conservation/publish/guide-for-authors',
        mode: 'blind', figFiles: true, titleExtra: ['ack', 'conflict'],
        limits: { words: { max: 8000, keys: [...ALL_FRONT, ...MAIN_TEXT, ...STATEMENTS, 'references'], captions: true, perFigTab: 300, label: 'Text and references, each figure or table counting as 300 words' }, abstract: [null, 250], keywords: [1, 7], highlights: true },
        notes: ['Acknowledgements only on the title page.', 'Figures as separate files (Figure_1, Figure_2…).', 'Highlights as a separate file: 3–5 bullets, max 85 characters each.'],
    },
    consbio: {
        group: 'Conservation & environment', name: 'Conservation Biology', url: 'https://conbio.onlinelibrary.wiley.com/hub/journal/15231739/homepage/forauthors.html',
        mode: 'blind', ln: true, figures: 'end', tables: 'end', titleExtra: ['ack'],
        limits: { words: { max: 7000, keys: ['abstract', 'keywords', ...MAIN_TEXT, ...STATEMENTS], label: 'Abstract through Acknowledgements, without references, legends or tables' }, abstract: [null, 300], keywords: [5, 8] },
        notes: ['Cover page as a separate file: impact statement, 5–8 keywords, word count and the Acknowledgements.', 'Tables and figures after the references, in that order; no text boxes.', 'Abstract limit of 300 words is from the journal’s style guide.'],
    },
    ecolind: {
        group: 'Conservation & environment', name: 'Ecological Indicators', url: 'https://www.sciencedirect.com/journal/ecological-indicators/publish/guide-for-authors',
        mode: 'standard', figFiles: true,
        limits: { abstract: [null, 250], keywords: [1, 7], highlights: true },
        notes: ['Single-anonymised review.', 'Figures in the text and also as separate files.', 'Highlights: 3–5 bullets, max 85 characters each.'],
    },
    stoten: {
        group: 'Conservation & environment', name: 'Science of the Total Environment', url: 'https://www.sciencedirect.com/journal/science-of-the-total-environment/publish/guide-for-authors',
        mode: 'standard', ln: true, figFiles: true,
        limits: { words: { soft: 7000, ...W_MAIN, label: 'Main text without references (typically 5,000–7,000)' }, abstract: [null, 300], keywords: [1, 7], figtab: { max: 8, label: 'figures plus tables' }, highlights: true },
        notes: ['Single-anonymised review.', 'A graphical abstract is required.', 'Highlights: 3–5 bullets, max 85 characters each.', 'References ideally up to 50.'],
    },
};

// ─────────────────────────────────────────────────────────────────────────────
// Counting (for the journal checks)
// ─────────────────────────────────────────────────────────────────────────────
const FIGCAP = /^(?:fig(?:ure)?s?\.?\s*\d+[a-z]?)(?:[.:|\s–—-]|$)/i;
const TABCAP = /^table\s*\d+[a-z]?(?:[.:|\s–—-]|$)/i;
const isCaption = e => e.kind === 'p' && (FIGCAP.test(e.text) || TABCAP.test(e.text)) && e.text.length < 1500;

function counts() {
    const nonSupp = st.elems.filter(e => e.key !== 'supplementary');
    const body = keys => nonSupp.filter(e => keys.includes(e.key) && !e.isHeader && e.kind === 'p' && !isCaption(e)).reduce((a, e) => a + e.words, 0);
    const abs = st.elems.filter(e => e.key === 'abstract');
    const absWords = Math.max(0, abs.reduce((a, e) => a + e.words, 0) - (abs.length ? 1 : 0));
    const kwText = st.elems.filter(e => e.key === 'keywords').map(e => e.text).join('; ').replace(/^\s*key[\s-]?words?\s*[:.—–-]?\s*/i, '');
    const keywords = kwText ? kwText.split(/\s*[;,·•|]\s*/).map(x => x.trim()).filter(x => x && !/^key[\s-]?words?$/i.test(x)).length : 0;
    const tables = nonSupp.filter(e => e.kind === 'tbl').length;
    const figures = nonSupp.filter(e => e.images && e.words < 25).length;
    const captionWords = nonSupp.filter(e => isCaption(e)).reduce((a, e) => a + e.words, 0);
    const hl = st.elems.filter(e => e.key === 'highlights' && !e.isHeader && e.text);
    const words = spec => body(spec.keys) + (spec.captions ? captionWords : 0) + (spec.perFigTab ? spec.perFigTab * (tables + figures) : 0);
    return { body, words, absWords, hasAbstract: abs.length > 0, keywords, tables, figures,
        highlights: { n: hl.length, long: hl.filter(e => e.text.replace(/^[•\-–*\s]+/, '').length > 85).length },
        references: nonSupp.filter(e => e.key === 'references' && !e.isHeader && e.text.length > 20).length };
}

// ─────────────────────────────────────────────────────────────────────────────
// Moving figures and tables out of the text
// ─────────────────────────────────────────────────────────────────────────────
const BACK = ['references', 'tables', 'fig_captions'];

function makeHeading(text) {
    const tpl = st.elems.find(e => e.isHeader && e.key === 'references' && e.kind === 'p')
        || st.elems.find(e => e.isHeader && e.heading && e.kind === 'p' && !['title', 'abstract', 'keywords'].includes(e.key))
        || st.elems.find(e => e.isHeader && e.kind === 'p');
    let p;
    if (tpl) {
        p = tpl.el.cloneNode(true);
        const doc = p.ownerDocument;
        const firstRun = p.getElementsByTagNameNS(W, 'r')[0];
        const rPr = firstRun && firstRun.getElementsByTagNameNS(W, 'rPr')[0];
        for (const c of [...p.childNodes]) if (!(c.nodeType === 1 && c.localName === 'pPr')) p.removeChild(c);
        const r = doc.createElementNS(W, 'w:r');
        if (rPr) r.appendChild(rPr.cloneNode(true));
        const t = doc.createElementNS(W, 'w:t'); t.textContent = text; r.appendChild(t);
        p.appendChild(r);
    } else {
        const doc = st.elems[0].el.ownerDocument;
        p = doc.createElementNS(W, 'w:p');
        const r = doc.createElementNS(W, 'w:r'), rPr = doc.createElementNS(W, 'w:rPr');
        rPr.appendChild(doc.createElementNS(W, 'w:b')); r.appendChild(rPr);
        const t = doc.createElementNS(W, 'w:t'); t.textContent = text; r.appendChild(t); p.appendChild(r);
    }
    return { el: p, kind: 'p', text, words: 0, key: 'other', isHeader: true, images: 0, synthetic: true };
}

function withoutImages(e) {
    const el = e.el.cloneNode(true);
    for (const tag of ['drawing', 'pict', 'object']) for (const n of [...el.getElementsByTagNameNS(W, tag)]) n.remove();
    for (const n of [...el.getElementsByTagNameNS('http://schemas.openxmlformats.org/markup-compatibility/2006', 'AlternateContent')]) n.remove();
    return { ...e, el, images: 0 };
}

/** Rearrange a manuscript's elements. Returns { elems, tablesFile } */
function arrange(elems, figMode, tabMode) {
    if ((figMode === 'keep' || !figMode) && (tabMode === 'keep' || !tabMode)) return { elems, tablesFile: null };
    const list = [...elems];
    const taken = new Set();
    const capNear = (i, re) => {
        for (const j of [i + 1, i - 1, i + 2]) {
            const e = list[j];
            if (e && !taken.has(j) && e.kind === 'p' && re.test(e.text) && !BACK.includes(e.key)) return j;
        }
        return -1;
    };
    const figs = [], tabs = [];
    list.forEach((e, i) => {
        if (BACK.includes(e.key) || e.key === 'supplementary') return;
        if (figMode && figMode !== 'keep' && e.kind === 'p' && e.images && e.words < 25) {
            const c = capNear(i, FIGCAP); taken.add(i); if (c >= 0) taken.add(c);
            figs.push({ fig: e, cap: c >= 0 ? list[c] : null });
        }
        if (tabMode && tabMode !== 'keep' && e.kind === 'tbl') {
            let c = -1;
            for (const j of [i - 1, i + 1]) { const x = list[j]; if (x && !taken.has(j) && x.kind === 'p' && TABCAP.test(x.text)) { c = j; break; } }
            taken.add(i); if (c >= 0) taken.add(c);
            tabs.push(c >= 0 && c < i ? [list[c], e] : c >= 0 ? [e, list[c]] : [e]);
        }
    });
    let rest = list.filter((_, i) => !taken.has(i));
    const lastIdx = keys => { let k = -1; rest.forEach((e, i) => { if (keys.includes(e.key)) k = i; }); return k; };

    let tablesFile = null;
    if (tabs.length) {
        const block = tabs.flat();
        if (tabMode === 'separate') {
            const existing = rest.filter(e => e.key === 'tables');
            rest = rest.filter(e => e.key !== 'tables');
            tablesFile = existing.length ? [...existing, ...block] : [makeHeading('Tables'), ...block];
        } else {
            const at = lastIdx(['tables']);
            if (at >= 0) rest.splice(at + 1, 0, ...block);
            else { const r = lastIdx(['references']); rest.splice(r >= 0 ? r + 1 : rest.length, 0, makeHeading('Tables'), ...block); }
        }
    }
    if (figs.length) {
        const block = figMode === 'captions' ? figs.filter(f => f.cap).map(f => f.cap)
            : figMode === 'grouped' ? [...figs.filter(f => f.cap).map(f => f.cap), ...figs.map(f => f.fig)]
            : figs.flatMap(f => f.cap ? [f.fig, f.cap] : [f.fig]);
        const at = lastIdx(['fig_captions']);
        if (at >= 0) rest.splice(at + 1, 0, ...block);
        else if (block.length) {
            const after = lastIdx(['tables', 'references']);
            const pos = after >= 0 ? after + 1 : rest.length;
            // keep moved tables (with their new heading) before the figures
            let p = pos; while (p < rest.length && (rest[p].kind === 'tbl' || TABCAP.test(rest[p].text || '') || (rest[p].synthetic && rest[p].text === 'Tables'))) p++;
            rest.splice(p, 0, makeHeading(figMode === 'captions' ? 'Figure captions' : 'Figures'), ...block);
        }
    }
    return { elems: rest, tablesFile };
}

// ─────────────────────────────────────────────────────────────────────────────
// State
// ─────────────────────────────────────────────────────────────────────────────
const st = { zip: null, base: '', docXml: '', elems: [], segs: [], mode: 'blind', journal: '', outputs: [] };

// ─────────────────────────────────────────────────────────────────────────────
// Reading
// ─────────────────────────────────────────────────────────────────────────────
function textOf(el) {
    let out = '';
    (function walk(n) {
        for (const c of n.childNodes) {
            if (c.nodeType !== 1) continue;
            if (c.localName === 'Fallback' || c.localName === 'delText' || c.localName === 'instrText') continue;
            if (c.namespaceURI === W && c.localName === 't') { out += c.textContent; continue; }
            if (c.namespaceURI === W && (c.localName === 'tab' || c.localName === 'br')) { out += ' '; continue; }
            walk(c);
        }
    })(el);
    return out.replace(/\s+/g, ' ').trim();
}

function styleOf(el) {
    if (el.localName !== 'p') return '';
    const ps = el.getElementsByTagNameNS(W, 'pStyle')[0];
    return ps ? (ps.getAttributeNS(W, 'val') || ps.getAttribute('w:val') || '') : '';
}

function isBold(el) {
    const runs = [...el.getElementsByTagNameNS(W, 'r')].filter(r => textOf(r));
    if (!runs.length) return false;
    return runs.every(r => { const p = r.getElementsByTagNameNS(W, 'rPr')[0]; return p && p.getElementsByTagNameNS(W, 'b').length; });
}

const wordCount = t => (t.match(/[\p{L}\p{N}][\p{L}\p{N}'’\-]*/gu) || []).length;

async function readDocx(file) {
    st.zip = await JSZip.loadAsync(await file.arrayBuffer());
    const main = st.zip.file('word/document.xml');
    if (!main) throw new Error('This does not look like a Word document.');
    st.docXml = await main.async('string');
    const doc = new DOMParser().parseFromString(st.docXml, 'application/xml');
    const body = doc.getElementsByTagNameNS(W, 'body')[0];
    if (!body) throw new Error('Could not find the document body.');
    st.elems = [];
    st.sectPr = null;
    for (const el of body.childNodes) {
        if (el.nodeType !== 1) continue;
        if (el.localName === 'sectPr') { st.sectPr = el; continue; }
        const text = textOf(el);
        const style = styleOf(el).toLowerCase();
        st.elems.push({
            el, kind: el.localName, text, words: wordCount(text),
            heading: /heading|title|kop|titre|überschrift|titulo|título/.test(style),
            bold: el.localName === 'p' && isBold(el),
            images: el.getElementsByTagNameNS('http://schemas.openxmlformats.org/drawingml/2006/main', 'blip').length
                + el.getElementsByTagNameNS('urn:schemas-microsoft-com:vml', 'imagedata').length,
            key: 'other', isHeader: false, seg: 0,
        });
    }
    detect();
}

// ─────────────────────────────────────────────────────────────────────────────
// Detection
// ─────────────────────────────────────────────────────────────────────────────
function detect() {
    const E = st.elems;
    for (const e of E) {
        if (e.kind !== 'p' || !e.text) continue;
        const short = e.text.length <= 80;
        for (const p of PATTERNS) {
            if (!p.re.test(e.text)) continue;
            const isHeadingLike = e.heading || e.bold || e.text.length <= 45;
            if ((short && isHeadingLike) || (p.inline && e.text.length < 3000 && /^[^\s:]+(?:\s+[^\s:]+){0,4}\s*[:.—–]/.test(e.text))) {
                e.key = p.key; e.isHeader = true;
            }
            break;
        }
    }
    // Supplementary only from a real heading (a sentence starting "Supplementary Table S1 shows…" is not a heading)
    for (const e of E) if (e.isHeader && e.key === 'supplementary' && !(e.heading || e.bold || e.text.length <= 60)) { e.isHeader = false; e.key = 'other'; }

    // Propagate forward
    let cur = 'other';
    for (const e of E) { if (e.isHeader) cur = e.key; else e.key = cur; }

    // An inline "Keywords: …" line is one paragraph; what follows belongs to the previous section only if no heading comes next
    for (let i = 0; i < E.length; i++) {
        if (E[i].isHeader && E[i].key === 'keywords' && E[i].text.length > 25) {
            for (let j = i + 1; j < E.length && !E[j].isHeader; j++) if (E[j].key === 'keywords' && E[j].text) E[j].key = 'other';
        }
    }

    // Tables anywhere in the main text stay where they are; captions "Figure 1." in the back matter become captions
    let inBack = false;
    for (const e of E) {
        if (['references', 'tables', 'fig_captions'].includes(e.key)) inBack = true;
        if (inBack && !e.isHeader && e.kind === 'p' && /^(?:fig(?:ure)?\.?\s*\d+|figure\s+[A-Z]?\d)/i.test(e.text) && e.key === 'references') e.key = 'fig_captions';
        if (inBack && !e.isHeader && e.kind === 'tbl' && e.key === 'references') e.key = 'tables';
    }
    frontMatter();
    segment();
}

function frontMatter() {
    const E = st.elems;
    const first = E.findIndex(e => e.isHeader && e.key !== 'other');
    const end = first === -1 ? Math.min(E.length, 12) : first;
    let phase = 'title', titleLines = 0;
    for (let i = 0; i < end; i++) {
        const e = E[i];
        if (e.isHeader) continue;
        const t = e.text;
        if (!t) { e.key = phase; continue; }
        if (/^(?:running\s+(?:head|title)|short\s+title|article\s+type|word\s+count)/i.test(t)) { e.key = 'other'; continue; }
        if (phase === 'title') {
            if (looksLikeAffiliation(t)) phase = 'affiliations';
            else if (looksLikeAuthors(t)) phase = 'authors';
            else if (++titleLines > 2) phase = 'authors';
        } else if (phase === 'authors' && looksLikeAffiliation(t)) phase = 'affiliations';
        e.key = phase;
    }
}

const looksLikeAuthors = t => {
    const commas = (t.match(/,|\band\b|&/g) || []).length;
    const words = t.split(/\s+/).length;
    return commas >= 1 && words >= 2 && words <= 60 && t.length < 500 && !/[.!?]$/.test(t.replace(/\d+$/, ''));
};
const looksLikeAffiliation = t =>
    /universit|institut|department|departament|college|laborator|cent(?:er|re)|school|faculty|museum|csic|cnrs|@|e-?mail|orcid|correspond/i.test(t)
    || /^\s*[\d¹²³⁴⁵⁶⁷⁸⁹*†‡§a-f]\s*[\s.)]/.test(t) && t.length < 300;

function segment() {
    let seg = -1, prevKey = null;
    for (const e of st.elems) {
        if (e.isHeader || e.key !== prevKey) seg++;
        e.seg = seg;
        prevKey = e.key;
    }
    buildSegs();
}

function buildSegs() {
    const map = new Map();
    for (const e of st.elems) {
        if (!map.has(e.seg)) map.set(e.seg, { id: e.seg, key: e.key, elems: [] });
        map.get(e.seg).elems.push(e);
    }
    st.segs = [...map.values()];
    for (const s of st.segs) {
        s.key = s.elems[0].key;
        const h = s.elems.find(e => e.text);
        s.heading = s.elems[0].isHeader ? s.elems[0].text : null;
        s.snippet = h ? h.text : (s.elems.some(e => e.images) ? '[image]' : '[empty]');
        s.words = s.elems.reduce((a, e) => a + e.words, 0);
        s.tables = s.elems.filter(e => e.kind === 'tbl').length;
        s.images = s.elems.reduce((a, e) => a + e.images, 0);
    }
}

function reassign(segId, key) {
    for (const e of st.elems) if (e.seg === segId) e.key = key;
    buildSegs();
}

// ─────────────────────────────────────────────────────────────────────────────
// Blinding check
// ─────────────────────────────────────────────────────────────────────────────
function authorTokens() {
    const front = st.elems.filter(e => e.key === 'authors' || e.key === 'affiliations');
    const names = new Set(), emails = new Set();
    for (const e of st.elems.filter(x => x.key === 'authors')) {
        const clean = e.text.replace(/[\d¹²³⁴⁵⁶⁷⁸⁹⁰*†‡§¶#]+/g, ' ').replace(/\s+/g, ' ');
        for (let part of clean.split(/,|;|\band\b|&/)) {
            part = part.trim().replace(/\(.*?\)/g, '').trim();
            const toks = part.split(/\s+/).filter(w => /^\p{Lu}[\p{L}'’\-]{2,}$/u.test(w));
            if (toks.length) names.add(toks[toks.length - 1]);
        }
    }
    for (const e of front) for (const m of e.text.match(/[\w.+-]+@[\w-]+\.[\w.-]+/g) || []) emails.add(m);
    return { names: [...names].filter(n => n.length > 2), emails: [...emails] };
}

function blindingReport(elems) {
    const { names, emails } = authorTokens();
    const hits = [];
    for (const n of [...names, ...emails]) {
        const re = new RegExp(`(?<![\\p{L}])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`, 'gu');
        let count = 0, example = '';
        for (const e of elems) {
            const m = e.text.match(re);
            if (m) {
                count += m.length;
                if (!example) {
                    const i = e.text.search(re);
                    example = (i > 40 ? '…' : '') + e.text.slice(Math.max(0, i - 40), i + n.length + 40) + (i + n.length + 40 < e.text.length ? '…' : '');
                }
            }
        }
        if (count) hits.push({ token: n, count, example });
    }
    return { names, emails, hits };
}

// ─────────────────────────────────────────────────────────────────────────────
// Building .docx files
// ─────────────────────────────────────────────────────────────────────────────
const SECTPR_AFTER_LN = ['pgNumType', 'cols', 'formProt', 'vAlign', 'noEndnote', 'titlePg', 'textDirection', 'bidi', 'rtlGutter', 'docGrid', 'printerSettings', 'sectPrChange'];
const PPR_AFTER_SPACING = ['ind', 'contextualSpacing', 'mirrorIndents', 'suppressOverlap', 'jc', 'textDirection', 'textAlignment', 'textboxTightWrap', 'outlineLvl', 'divId', 'cnfStyle', 'rPr', 'sectPr', 'pPrChange'];
const KEEP_REL_TYPES = ['styles', 'stylesWithEffects', 'settings', 'fontTable', 'theme', 'numbering', 'webSettings', 'footnotes', 'endnotes', 'customXml', 'glossaryDocument', 'comments', 'commentsExtended', 'commentsIds', 'commentsExtensible', 'people'];
const IDENTIFYING_PARTS = /^word\/(?:comments(?:Extended|Ids|Extensible)?|people)\.xml$/;

function insertBefore(parent, node, laterNames) {
    for (const c of parent.childNodes) if (c.nodeType === 1 && laterNames.includes(c.localName)) { parent.insertBefore(node, c); return; }
    parent.appendChild(node);
}

function addLineNumbers(doc) {
    for (const sp of doc.getElementsByTagNameNS(W, 'sectPr')) {
        for (const old of [...sp.getElementsByTagNameNS(W, 'lnNumType')]) old.remove();
        const ln = doc.createElementNS(W, 'w:lnNumType');
        ln.setAttributeNS(W, 'w:countBy', '1');
        ln.setAttributeNS(W, 'w:restart', 'continuous');
        insertBefore(sp, ln, SECTPR_AFTER_LN);
    }
}

function doubleSpace(doc, body) {
    for (const p of [...body.getElementsByTagNameNS(W, 'p')]) {
        let a = p.parentNode, inTable = false;
        while (a && a !== body) { if (a.localName === 'tbl') { inTable = true; break; } a = a.parentNode; }
        if (inTable) continue;
        let pPr = [...p.childNodes].find(c => c.nodeType === 1 && c.localName === 'pPr');
        if (!pPr) { pPr = doc.createElementNS(W, 'w:pPr'); p.insertBefore(pPr, p.firstChild); }
        let sp = [...pPr.childNodes].find(c => c.nodeType === 1 && c.localName === 'spacing');
        if (!sp) { sp = doc.createElementNS(W, 'w:spacing'); insertBefore(pPr, sp, PPR_AFTER_SPACING); }
        sp.setAttributeNS(W, 'w:line', '480');
        sp.setAttributeNS(W, 'w:lineRule', 'auto');
    }
}

function scrubAuthorsInXml(xml) {
    // Tracked changes and comments carry w:author / w:initials attributes
    return xml.replace(/\b(w:author|w:initials)="[^"]*"/g, (m, a) => `${a}="${a === 'w:author' ? 'Author' : 'A'}"`);
}

function stripComments(body) {
    for (const tag of ['commentRangeStart', 'commentRangeEnd']) for (const n of [...body.getElementsByTagNameNS(W, tag)]) n.remove();
    for (const ref of [...body.getElementsByTagNameNS(W, 'commentReference')]) {
        const run = ref.parentNode;
        if (run && run.localName === 'r' && [...run.childNodes].filter(c => c.nodeType === 1 && c.localName !== 'rPr').length === 1) run.remove();
        else ref.remove();
    }
}

function noteParagraph(doc, text) {
    const p = doc.createElementNS(W, 'w:p');
    const pPr = doc.createElementNS(W, 'w:pPr');
    const jc = doc.createElementNS(W, 'w:jc'); jc.setAttributeNS(W, 'w:val', 'center'); pPr.appendChild(jc);
    p.appendChild(pPr);
    const r = doc.createElementNS(W, 'w:r');
    const rPr = doc.createElementNS(W, 'w:rPr');
    rPr.appendChild(doc.createElementNS(W, 'w:i'));
    const col = doc.createElementNS(W, 'w:color'); col.setAttributeNS(W, 'w:val', '666666'); rPr.appendChild(col);
    const t = doc.createElementNS(W, 'w:t'); t.textContent = text;
    r.appendChild(rPr); r.appendChild(t); p.appendChild(r);
    return p;
}

function collectRIds(node, set) {
    if (node.nodeType !== 1) return;
    for (const a of node.attributes) if (/^(?:id|embed|link|href|pict|dm|lo|qs|cs)$/.test(a.localName) && /^rId/.test(a.value)) set.add(a.value);
    for (const c of node.childNodes) collectRIds(c, set);
}

async function buildDocx(elems, opt) {
    const parser = new DOMParser(), ser = new XMLSerializer();
    const doc = parser.parseFromString(st.docXml, 'application/xml');
    const body = doc.getElementsByTagNameNS(W, 'body')[0];
    while (body.firstChild) body.removeChild(body.firstChild);
    if (opt.note) body.appendChild(noteParagraph(doc, opt.note));
    for (const e of elems) body.appendChild(doc.importNode(e.el, true));
    if (st.sectPr) body.appendChild(doc.importNode(st.sectPr, true));
    if (opt.lineNumbers) addLineNumbers(doc);
    if (opt.doubleSpace) doubleSpace(doc, body);
    if (opt.blind) stripComments(body);

    // Relationships actually used (body, including header/footer references in sectPr)
    const used = new Set();
    collectRIds(body, used);
    const relsXml = await st.zip.file('word/_rels/document.xml.rels').async('string');
    const relsDoc = parser.parseFromString(relsXml, 'application/xml');
    const rels = [...relsDoc.getElementsByTagName('Relationship')];
    const keep = rels.filter(r => {
        const type = (r.getAttribute('Type') || '').split('/').pop();
        if (opt.blind && /^(?:comments|commentsExtended|commentsIds|commentsExtensible|people)$/.test(type)) return false;
        return used.has(r.getAttribute('Id')) || KEEP_REL_TYPES.includes(type);
    });
    const root = relsDoc.documentElement;
    while (root.firstChild) root.removeChild(root.firstChild);
    keep.forEach(r => root.appendChild(r));

    // Media still needed: by kept document rels or by any other part (e.g. a logo in the header)
    const needed = new Set(keep.filter(r => r.getAttribute('TargetMode') !== 'External').map(r => 'word/' + (r.getAttribute('Target') || '').replace(/^\/?word\//, '').replace(/^\.\//, '')));
    const otherRels = Object.keys(st.zip.files).filter(p => p.endsWith('.rels') && p !== 'word/_rels/document.xml.rels');
    for (const p of otherRels) {
        const x = await st.zip.file(p).async('string');
        for (const m of x.matchAll(/Target="([^"]+)"/g)) needed.add('word/' + m[1].replace(/^\.\.\//, '').replace(/^\/?word\//, ''));
    }

    let docXml = ser.serializeToString(doc);
    if (opt.blind) docXml = scrubAuthorsInXml(docXml);

    const out = new JSZip();
    const jobs = [];
    st.zip.forEach((path, entry) => {
        if (entry.dir || path === 'word/document.xml' || path === 'word/_rels/document.xml.rels') return;
        if (path.startsWith('word/media/') && !needed.has(path)) return;
        if (opt.blind && IDENTIFYING_PARTS.test(path)) return;
        if (opt.blind && /^word\/_rels\/(?:comments|people)/.test(path)) return;
        jobs.push((async () => {
            if (opt.blind && (path === 'docProps/core.xml' || path === 'docProps/app.xml' || /^word\/(?:footnotes|endnotes|header\d*|footer\d*)\.xml$/.test(path) || path === '[Content_Types].xml')) {
                let x = await entry.async('string');
                if (path === 'docProps/core.xml') x = x.replace(/<(dc:creator|cp:lastModifiedBy)>[^<]*<\/\1>/g, '<$1></$1>').replace(/<(dc:creator|cp:lastModifiedBy)\/>/g, '<$1></$1>');
                else if (path === 'docProps/app.xml') x = x.replace(/<(Company|Manager)>[^<]*<\/\1>/g, '<$1></$1>');
                else if (path === '[Content_Types].xml') x = x.replace(/<Override[^>]*PartName="\/word\/(?:comments(?:Extended|Ids|Extensible)?|people)\.xml"[^>]*\/>/g, '');
                else x = scrubAuthorsInXml(x);
                out.file(path, x);
            } else out.file(path, await entry.async('uint8array'));
        })());
    });
    await Promise.all(jobs);
    out.file('word/document.xml', docXml);
    out.file('word/_rels/document.xml.rels', ser.serializeToString(relsDoc));
    return out.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', compression: 'DEFLATE', compressionOptions: { level: 6 } });
}

async function extractFigures(elems) {
    const relsXml = await st.zip.file('word/_rels/document.xml.rels').async('string');
    const targets = {};
    for (const m of relsXml.matchAll(/<Relationship\b[^>]*>/g)) {
        const id = (m[0].match(/Id="([^"]+)"/) || [])[1], t = (m[0].match(/Target="([^"]+)"/) || [])[1];
        if (id && t && /media\//.test(t)) targets[id] = 'word/' + t.replace(/^\/?word\//, '');
    }
    const order = [];
    for (const e of elems) {
        const ids = new Set();
        collectRIds(e.el, ids);
        for (const id of ids) if (targets[id] && !order.includes(targets[id])) order.push(targets[id]);
    }
    const figs = [];
    let n = 0;
    for (const path of order) {
        const f = st.zip.file(path);
        if (!f) continue;
        const ext = path.split('.').pop().toLowerCase();
        if (['emf', 'wmf'].includes(ext) && order.length > 1) continue;      // usually equations or vector clip-art
        const data = await f.async('uint8array');
        if (data.length < 4000) continue;                                       // icons, bullets, tiny logos
        figs.push({ name: `Figure_${++n}.${ext === 'jpeg' ? 'jpg' : ext}`, data, size: data.length });
    }
    return figs;
}

// ─────────────────────────────────────────────────────────────────────────────
// Rendering
// ─────────────────────────────────────────────────────────────────────────────
const els = {
    drop: $('drop'), file: $('file-input'), uploadCard: $('upload-card'), loaded: $('loaded'), loadedName: $('loaded-name'), loadedMeta: $('loaded-meta'),
    review: $('review'), stats: $('stats'), outline: $('outline'), outlineNote: $('outline-note'),
    setup: $('setup'), modes: $('modes'), plan: $('plan'), blindCard: $('blind-card'),
    optLn: $('opt-ln'), optDs: $('opt-ds'), optFig: $('opt-fig'), optNote: $('opt-note'), noteRow: $('note-row'),
    figPlace: $('fig-place'), tabPlace: $('tab-place'), journal: $('journal'), journalCard: $('journal-card'),
    generate: $('generate'), results: $('results'), files: $('out-files'), zipBtn: $('zip-btn'), toast: $('toast'),
};

const fileClass = id => id === 'title_page' ? 'title_page' : (id === 'supplementary' || id === 'tables') ? 'supplementary' : 'ms';
const fileShort = f => f.id === 'title_page' ? 'Title page' : f.id === 'supplementary' ? 'Supplement' : f.blind ? 'Blinded' : 'Manuscript';

function filesFor(mode) {
    const extra = (JOURNALS[st.journal] || {}).titleExtra || [];
    return MODES[mode].files.map(f => {
        let sections = f.sections;
        const hasTitle = MODES[mode].files.some(x => x.id === 'title_page');
        if (extra.length && hasTitle && sections !== 'all') {
            sections = f.id === 'title_page' ? [...new Set([...sections, ...extra])] : sections.filter(k => !extra.includes(k));
        }
        return { ...f, sections, elems: sections === 'all' ? st.elems : st.elems.filter(e => sections.includes(e.key)) };
    });
}

function renderStats() {
    const c = counts();
    const box = (v, l, hint = '') => `<div class="stat"${hint ? ` title="${esc(hint)}"` : ''}><b>${v.toLocaleString()}</b><span>${l}</span></div>`;
    els.stats.innerHTML = box(c.body(MAIN_TEXT), 'words in main text', 'Introduction to Conclusions, without headings, captions or tables')
        + box(c.absWords, 'words in abstract') + box(c.keywords, 'keywords') + box(c.references, 'references') + box(c.tables + c.figures, 'figures and tables');
}

function renderJournal() {
    const j = JOURNALS[st.journal];
    if (!j) { els.journalCard.hidden = true; return; }
    const c = counts();
    const rows = [];
    // status: 'ok' | 'na' (guide only / not stated) | text of the problem
    const row = (status, label, value, limit, sub = '') => rows.push(`<li class="${status === 'ok' ? 'ok' : status === 'na' ? 'na' : 'bad'}"><span class="jl">${label}${status !== 'ok' && status !== 'na' ? `<em>${status}</em>` : ''}${sub ? `<small>${esc(sub)}</small>` : ''}</span><span class="jv">${value}</span><span class="jlim">${limit}</span></li>`);
    const range = (n, mn, mx, few, many) => n < (mn ?? -Infinity) ? few : n > (mx ?? Infinity) ? many : 'ok';
    const L = j.limits;
    if (L.words) {
        const n = c.words(L.words);
        if (L.words.max) row(range(n, null, L.words.max, '', `${(n - L.words.max).toLocaleString()} over`), 'Words', n.toLocaleString(), `max ${L.words.max.toLocaleString()}`, L.words.label);
        else row(n > L.words.soft ? 'na' : 'ok', 'Words', n.toLocaleString(), `about ${L.words.soft.toLocaleString()}`, L.words.label);
    }
    if (L.abstract) {
        const [mn, mx] = L.abstract;
        row(c.hasAbstract ? range(c.absWords, mn, mx, `${mn - c.absWords} too few`, `${c.absWords - mx} over`) : 'not found', 'Abstract words', c.hasAbstract ? c.absWords : '–', mn != null ? `${mn}–${mx}` : `max ${mx}`);
    }
    if (L.keywords) {
        const [mn, mx] = L.keywords;
        row(c.keywords ? range(c.keywords, mn, mx, 'too few', 'too many') : 'not found', 'Keywords', c.keywords || '–', mn == null ? `up to ${mx}` : mn === mx ? `exactly ${mx}` : `${mn}–${mx}`);
    }
    if (L.figtab) {
        const n = c.tables + c.figures;
        if (L.figtab.max) row(range(n, null, L.figtab.max, '', `${n - L.figtab.max} over`), 'Figures and tables', n, `max ${L.figtab.max}`, L.figtab.label);
        else row(n > L.figtab.soft ? 'na' : 'ok', 'Figures and tables', n, `about ${L.figtab.soft}`, L.figtab.label);
    }
    if (L.highlights) {
        const h = c.highlights;
        row(!h.n ? 'not found' : h.n < 3 ? 'too few' : h.n > 5 ? 'too many' : h.long ? `${h.long} over 85 characters` : 'ok', 'Highlights', h.n || '–', '3–5 bullets, ≤85 characters', 'Required, as a separate file');
    }
    const bad = rows.filter(r => r.startsWith('<li class="bad"')).length;
    els.journalCard.hidden = false;
    els.journalCard.className = 'journal-card' + (bad ? ' has-bad' : '');
    els.journalCard.innerHTML = `
        <div class="jc-head"><h3>${esc(j.name)}</h3><a href="${j.url}" target="_blank" rel="noopener">Author guidelines</a></div>
        <p class="jc-sum">${bad ? `${bad} thing${bad > 1 ? 's' : ''} outside the journal’s limits.` : 'Within the limits the guidelines state.'} Settings below were set for this journal; you can still change them.</p>
        <ul class="jc-rows">${rows.join('')}</ul>
        ${j.notes.length ? `<ul class="jc-notes">${j.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
        <p class="jc-src">From the journal’s author guidelines, checked ${CHECKED}. Guidelines change, so check the link before submitting.</p>`;
}

function applyJournal(key) {
    st.journal = key;
    const j = JOURNALS[key];
    if (j) {
        st.mode = j.mode;
        // What the guidelines don't ask for goes back to the neutral default
        els.optLn.checked = !!j.ln;
        els.optDs.checked = !!j.ds;
        els.figPlace.value = j.figures || 'keep';
        els.tabPlace.value = j.tables || 'keep';
        els.optFig.checked = !!j.figFiles;
    }
    renderModes(); renderPlan(); renderJournal();
    els.results.hidden = true;
}

function renderOutline() {
    const opts = SECTIONS.map(x => `<option value="${x.key}">${x.label}</option>`).join('');
    const files = filesFor(st.mode);
    const dests = key => {
        const hit = files.filter(f => f.sections === 'all' || f.sections.includes(key));
        return hit.length ? hit.map(f => `<span class="dest ${fileClass(f.id)}">${fileShort(f)}</span>`).join('') : '<span class="dest none">Left out</span>';
    };
    els.outline.innerHTML = st.segs.map(sg => `
        <li class="seg">
            <select data-seg="${sg.id}" aria-label="Section">${opts.replace(`value="${sg.key}"`, `value="${sg.key}" selected`)}</select>
            <div class="seg-text">${segText(sg)}</div>
            <div class="seg-meta"><span class="seg-words">${sg.words ? `${sg.words.toLocaleString()} words` : ''}${sg.tables ? `, ${sg.tables} table${sg.tables > 1 ? 's' : ''}` : ''}${sg.images ? `, ${sg.images} image${sg.images > 1 ? 's' : ''}` : ''}</span>${dests(sg.key)}</div>
        </li>`).join('');
    const found = new Set(st.elems.map(e => e.key));
    const missing = ['abstract', 'intro', 'methods', 'results', 'discussion', 'references'].filter(k => !found.has(k));
    els.outlineNote.innerHTML = missing.length
        ? `<span class="dot warn"></span>Not found: <b>${missing.map(k => LABEL[k]).join(', ')}</b>. If they exist, pick the right section in the list. Nothing is ever lost: unassigned text goes to “Other”.`
        : `<span class="dot ok"></span>All main sections found. Check the list and change anything that’s in the wrong place.`;
}

function segText(s) {
    if (!s.heading) return `<span>${esc(s.snippet.slice(0, 160))}</span>`;
    const inline = s.heading.match(/^([^:.—–]{2,60}[:.—–])\s*(.+)$/);
    if (inline && s.heading.length > 60) return `<b>${esc(inline[1])}</b><span>${esc(inline[2].slice(0, 140))}</span>`;
    return `<b>${esc(s.heading.slice(0, 120))}</b><span>${esc((s.elems.find((e, i) => i > 0 && e.text)?.text || '').slice(0, 140))}</span>`;
}

function renderModes() {
    els.modes.innerHTML = Object.entries(MODES).map(([k, m]) => `
        <button class="mode ${st.mode === k ? 'on' : ''}" data-mode="${k}" role="radio" aria-checked="${st.mode === k}">
            <span class="mode-top"><span class="mode-name">${m.name}</span><span class="mode-count">${m.short}</span></span>
            <span class="mode-desc">${m.desc}</span>
        </button>`).join('');
    els.noteRow.hidden = st.mode !== 'blind';
    if (st.segs.length) renderOutline();
}

function miniLines(f) {
    const keys = [...new Set(f.elems.map(e => e.key))];
    let html = keys.slice(0, 9).map(k => `<li>${LABEL[k]}</li>`).join('') + (keys.length > 9 ? `<li>and ${keys.length - 9} more</li>` : '');
    if (fileClass(f.id) === 'ms') {
        if (els.figPlace.value === 'end') html += '<li class="moved">Figures moved to the end</li>';
        if (els.figPlace.value === 'captions') html += '<li class="moved">Figures removed, captions at the end</li>';
        if (els.tabPlace.value === 'end') html += '<li class="moved">Tables moved to the end</li>';
        if (els.tabPlace.value === 'separate') html += '<li class="moved">Tables in their own file</li>';
    }
    if (f.blind) html += '<li class="gone">names</li><li class="gone">affiliations</li>';
    return html;
}

function renderPlan() {
    const files = filesFor(st.mode);
    els.plan.innerHTML = files.map(f => {
        const words = f.elems.reduce((a, e) => a + e.words, 0);
        const empty = !f.elems.length;
        return `<li class="mini ${fileClass(f.id)} ${empty ? 'empty' : ''}">
            <div class="mini-name">${esc(st.base)}_${f.id}.docx${f.blind ? ' <span class="tag-blind">blinded</span>' : ''}</div>
            <div class="mini-desc">${empty ? 'Nothing goes in this file, so it will be skipped.' : esc(f.desc)}</div>
            ${empty ? '' : `<ul class="mini-lines">${miniLines(f)}</ul>`}
            <div class="mini-foot"><span>${empty ? '' : `${words.toLocaleString()} words`}</span></div>
        </li>`;
    }).join('') + (els.tabPlace.value === 'separate' && st.elems.some(e => e.kind === 'tbl' && e.key !== 'supplementary') ? `<li class="mini supplementary"><div class="mini-name">${esc(st.base)}_tables.docx</div><div class="mini-desc">Every table from the main text, with its caption.</div><ul class="mini-lines"><li>Tables</li></ul><div class="mini-foot"><span>${st.elems.filter(e => e.kind === 'tbl' && e.key !== 'supplementary').length} tables</span></div></li>` : '') + (els.optFig.checked ? `<li class="mini fig"><div class="mini-name">figures/</div><div class="mini-desc">Each image in the manuscript as its own file, numbered in order of appearance.</div><ul class="mini-lines"><li>Figure_1</li><li>Figure_2</li><li>…</li></ul><div class="mini-foot"><span>Supplement images are left out</span></div></li>` : '');
    renderBlinding();
}

function renderBlinding() {
    if (st.mode !== 'blind') { els.blindCard.hidden = true; return; }
    const blindFile = filesFor('blind').find(f => f.blind);
    const r = blindingReport(blindFile.elems);
    els.blindCard.hidden = false;
    const removed = `<ul class="checklist"><li>Author name removed from file properties</li><li>Comments removed</li><li>Names on tracked changes replaced with “Author”</li><li>Acknowledgements, funding and author contributions moved to the title page</li></ul>`;
    if (!r.names.length) {
        els.blindCard.className = 'blind-card';
        els.blindCard.innerHTML = `<h3>Blinding check</h3><p>No author names detected. If your author line is in the wrong section above, set it to “Authors” so the check can run.</p>${removed}`;
        return;
    }
    if (!r.hits.length) {
        els.blindCard.className = 'blind-card ok';
        els.blindCard.innerHTML = `<h3><span class="dot ok"></span>No author names in the blinded manuscript</h3><p>Checked for ${r.names.map(esc).join(', ')}${r.emails.length ? ' and e-mail addresses' : ''}.</p>${removed}`;
        return;
    }
    els.blindCard.className = 'blind-card warn';
    els.blindCard.innerHTML = `<h3><span class="dot warn"></span>${r.hits.length} author name${r.hits.length > 1 ? 's' : ''} still in the blinded manuscript</h3>
        <p>Usually self-citations. Many journals accept them written in the third person; others want “(Author, 2023)”. Check your journal’s rules and edit the Word file if needed.</p>
        <ul class="hits">${r.hits.map(h => `<li><b>${esc(h.token)}</b> <span class="n">${h.count}×</span><q>${esc(h.example)}</q></li>`).join('')}</ul>${removed}`;
}

const docSvg = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/></svg>';
const lockSvg = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
const imgSvg = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/></svg>';

// ─────────────────────────────────────────────────────────────────────────────
// Generate & download
// ─────────────────────────────────────────────────────────────────────────────
const fmtSize = b => b < 1024 ? `${b} B` : b < 1048576 ? `${Math.round(b / 1024)} KB` : `${(b / 1048576).toFixed(1)} MB`;

async function generate() {
    els.generate.disabled = true;
    els.generate.innerHTML = '<span class="spin"></span>Building files…';
    st.outputs = [];
    try {
        let tablesFile = null;
        for (const f of filesFor(st.mode)) {
            if (!f.elems.length) continue;
            let elems = f.elems;
            if (fileClass(f.id) === 'ms') {
                const a = arrange(elems, els.figPlace.value, els.tabPlace.value);
                elems = a.elems;
                if (a.tablesFile) tablesFile = a.tablesFile;
            }
            const blob = await buildDocx(elems, {
                blind: !!f.blind,
                lineNumbers: els.optLn.checked && f.id !== 'title_page',
                doubleSpace: els.optDs.checked && f.id !== 'title_page',
                note: f.blind && els.optNote.checked ? 'This manuscript has been anonymised for double-blind peer review.' : '',
            });
            st.outputs.push({ id: f.id, name: `${st.base}_${f.id}.docx`, blob, label: f.label, blind: !!f.blind });
        }
        if (tablesFile) {
            const blob = await buildDocx(tablesFile, { blind: st.mode === 'blind', lineNumbers: els.optLn.checked, doubleSpace: false });
            st.outputs.push({ id: 'tables', name: `${st.base}_tables.docx`, blob, label: 'Tables' });
        }
        if (els.optFig.checked) {
            const main = st.elems.filter(e => e.key !== 'supplementary');
            for (const fig of await extractFigures(main)) st.outputs.push({ name: `figures/${fig.name}`, blob: new Blob([fig.data]), label: 'Figure', fig: true });
        }
        renderResults();
        toast(`${st.outputs.length} file${st.outputs.length > 1 ? 's' : ''} ready`);
    } catch (e) {
        console.error(e);
        toast('Something went wrong: ' + e.message);
    }
    els.generate.disabled = false;
    els.generate.textContent = 'Build files again';
}

function renderResults() {
    els.results.hidden = false;
    const docs = st.outputs.filter(o => !o.fig), figs = st.outputs.filter(o => o.fig);
    els.files.innerHTML = docs.map(o => `
        <li class="mini ${fileClass(o.id)}">
            <div class="mini-name">${esc(o.name)}${o.blind ? ' <span class="tag-blind">blinded</span>' : ''}</div>
            <div class="mini-desc">${esc(o.label)}, ${fmtSize(o.blob.size)}</div>
            <div class="mini-foot"><span></span><button class="btn small" data-dl="${st.outputs.indexOf(o)}">Download</button></div>
        </li>`).join('')
        + (figs.length ? `<li class="mini fig"><div class="mini-name">${figs.length} figure${figs.length > 1 ? 's' : ''}</div><div class="mini-desc">${figs.map(f => esc(f.name.replace('figures/', ''))).join(', ')}</div><div class="mini-foot"><span>In the ZIP</span></div></li>` : '');
    els.zipBtn.textContent = `Download all ${st.outputs.length} files as ZIP`;
    els.results.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

let downloadsCap;
async function save(name, blob) {
    // Inside the Claude preview, use its download capability; on GitHub Pages a normal link works.
    if (window.claude && typeof window.claude.use === 'function') {
        try {
            downloadsCap ??= await window.claude.use('downloads');
            if (downloadsCap) { await downloadsCap.save({ filename: name, data: blob }); return; }
        } catch (e) { if (e && e.name === 'AbortError') return; }
    }
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement('a'), { href: url, download: name.split('/').pop() });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
}

async function saveZip() {
    const z = new JSZip();
    for (const o of st.outputs) z.file(o.name, await o.blob.arrayBuffer());
    await save(`${st.base}_submission.zip`, await z.generateAsync({ type: 'blob', mimeType: 'application/zip', compression: 'DEFLATE' }));
}

function toast(msg) {
    els.toast.textContent = msg; els.toast.hidden = false;
    requestAnimationFrame(() => els.toast.classList.add('show'));
    clearTimeout(toast.t);
    toast.t = setTimeout(() => { els.toast.classList.remove('show'); setTimeout(() => (els.toast.hidden = true), 200); }, 2600);
}

// ─────────────────────────────────────────────────────────────────────────────
// Flow
// ─────────────────────────────────────────────────────────────────────────────
async function handleFile(file) {
    if (!file) return;
    const ext = file.name.split('.').pop().toLowerCase();
    if (ext !== 'docx') { toast(ext === 'doc' ? 'Old .doc format: open it in Word and save as .docx first.' : 'Please choose a .docx file.'); return; }
    els.uploadCard.classList.add('busy');
    try {
        await readDocx(file);
        st.base = file.name.replace(/\.docx$/i, '').replace(/[^\p{L}\p{N}._-]+/gu, '_').slice(0, 60);
        els.loadedName.textContent = file.name;
        els.loadedMeta.textContent = `${fmtSize(file.size)}, ${st.elems.length} paragraphs and tables`;
        els.loaded.hidden = false;
        els.drop.classList.add('has-file');
        $('drop-empty').innerHTML = '<strong>Ready to split</strong><span>Drop another file to replace it</span>';
        els.review.hidden = false; els.setup.hidden = false; els.results.hidden = true;
        renderStats(); renderOutline(); renderModes(); renderPlan(); renderJournal();
        els.generate.textContent = 'Build files';
        els.review.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) {
        console.error(e);
        toast('Could not read this file: ' + e.message);
    }
    els.uploadCard.classList.remove('busy');
}

function reset() {
    Object.assign(st, { zip: null, base: '', docXml: '', elems: [], segs: [], outputs: [] });
    els.loaded.hidden = true;
    els.drop.classList.remove('has-file');
    $('drop-empty').innerHTML = '<strong>Drop your .docx here</strong><span>or <u>choose a file</u></span>';
    els.review.hidden = true; els.setup.hidden = true; els.results.hidden = true;
    els.file.value = '';
}

els.drop.addEventListener('click', () => els.file.click());
els.drop.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); els.file.click(); } });
els.file.addEventListener('change', () => handleFile(els.file.files[0]));
['dragenter', 'dragover'].forEach(ev => window.addEventListener(ev, e => { e.preventDefault(); els.uploadCard.classList.add('over'); }));
['dragleave', 'drop'].forEach(ev => window.addEventListener(ev, e => { e.preventDefault(); if (ev === 'drop' || !e.relatedTarget) els.uploadCard.classList.remove('over'); }));
window.addEventListener('drop', e => { if (e.dataTransfer?.files?.[0]) handleFile(e.dataTransfer.files[0]); });
$('change-file').addEventListener('click', () => { reset(); els.file.click(); });

els.outline.addEventListener('change', e => {
    const s = e.target.closest('[data-seg]');
    if (!s) return;
    reassign(+s.dataset.seg, s.value);
    renderStats(); renderOutline(); renderPlan(); renderJournal();
});
els.modes.addEventListener('click', e => {
    const b = e.target.closest('[data-mode]');
    if (!b) return;
    st.mode = b.dataset.mode;
    renderModes(); renderPlan();
    els.results.hidden = true;
});
[els.optLn, els.optDs, els.optFig, els.optNote, els.figPlace, els.tabPlace].forEach(o => o.addEventListener('change', () => { renderPlan(); els.results.hidden = true; }));
(function buildJournalMenu() {
    const groups = {};
    for (const [k, j] of Object.entries(JOURNALS)) (groups[j.group] ||= []).push([k, j]);
    els.journal.innerHTML = '<option value="">No preset, I’ll choose</option>' + Object.entries(groups).map(([g, list]) =>
        `<optgroup label="${esc(g)}">${list.sort((a, b) => a[1].name.localeCompare(b[1].name)).map(([k, j]) => `<option value="${k}">${esc(j.name)}</option>`).join('')}</optgroup>`).join('');
})();
els.journal.addEventListener('change', () => applyJournal(els.journal.value));
els.generate.addEventListener('click', generate);
els.files.addEventListener('click', e => { const b = e.target.closest('[data-dl]'); if (b) { const o = st.outputs[+b.dataset.dl]; save(o.name, o.blob); } });
els.zipBtn.addEventListener('click', saveZip);

// expose for tests
window.__splitter = { st, buildDocx, filesFor, blindingReport, arrange, counts };
})();
