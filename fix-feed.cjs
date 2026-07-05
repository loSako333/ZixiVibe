const fs = require('fs');
let content = fs.readFileSync('src/components/FeedView.tsx', 'utf8');
content = content.replace(/\$\{post\.overlayPosition \|\| "bottom-\[15%\] inset-x-0"\}/g, "${(post.overlayPosition || '').replace('left-1/2 -translate-x-1/2', 'inset-x-0') || 'bottom-[15%] inset-x-0'}");
content = content.replace(/\$\{activePost\.overlayPosition \|\| "bottom-\[15%\] inset-x-0"\}/g, "${(activePost.overlayPosition || '').replace('left-1/2 -translate-x-1/2', 'inset-x-0') || 'bottom-[15%] inset-x-0'}");
fs.writeFileSync('src/components/FeedView.tsx', content);

let memContent = fs.readFileSync('src/components/MemoriesView.tsx', 'utf8');
memContent = memContent.replace(/\$\{post\.overlayPosition \|\| "bottom-\[15%\] inset-x-0"\}/g, "${(post.overlayPosition || '').replace('left-1/2 -translate-x-1/2', 'inset-x-0') || 'bottom-[15%] inset-x-0'}");
fs.writeFileSync('src/components/MemoriesView.tsx', memContent);
