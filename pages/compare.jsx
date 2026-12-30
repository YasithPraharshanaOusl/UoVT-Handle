// Preserve existing bookmarks without maintaining a second page template.
export default function(req,res) { return res.redirect(301, '/about#platform-comparison'); }
