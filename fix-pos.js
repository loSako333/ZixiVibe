const fs = require('fs');
let content = fs.readFileSync('src/components/ZixiAIModal.tsx', 'utf8');
content = content.replace("top-[15%] left-1/2 -translate-x-1/2", "top-[15%] inset-x-0");
content = content.replace("top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2", "top-1/2 -translate-y-1/2 inset-x-0");
content = content.replace("bottom-[15%] left-1/2 -translate-x-1/2", "bottom-[15%] inset-x-0");
fs.writeFileSync('src/components/ZixiAIModal.tsx', content);
