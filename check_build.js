
import fs from 'fs';

try {
    const html = fs.readFileSync('dist/index.html', 'utf8');
    console.log('--- INDEX.HTML CONTENT START ---');
    console.log(html);
    console.log('--- INDEX.HTML CONTENT END ---');

    // Check for base tag
    if (html.includes('<base')) {
        console.log('WARNING: Found <base> tag!');
    }

    // Check for script src (o bundle do Vite, não o primeiro <script> da
    // página — senão o match cai no CDN do JSZip e o diagnóstico mente)
    const scriptSrcs = [...html.matchAll(/<script[^>]+src=["']([^"']+)["']/g)].map(m => m[1]);
    const bundleScript = scriptSrcs.find(s => s.includes('build-assets/')) || scriptSrcs[0];
    if (bundleScript) {
        console.log('Script source:', bundleScript);
        if (bundleScript.startsWith('/lumina/')) {
            console.log('PASS: Script path is EXPLICIT SUBDIRECTORY');
        } else {
            console.log('FAIL: Script path is NOT /lumina/');
        }
    }

    // Check for css link (idem: o CSS do bundle Vite)
    const cssHrefs = [...html.matchAll(/<link[^>]+href=["']([^"']+)["']/g)].map(m => m[1]);
    const bundleCss = cssHrefs.find(h => h.includes('build-assets/')) || cssHrefs[0];
    if (bundleCss) {
        console.log('CSS source:', bundleCss);
        if (bundleCss.startsWith('/lumina/')) {
            console.log('PASS: CSS path is under configured base /lumina/');
        } else {
            console.log('FAIL: CSS path is NOT under /lumina/');
        }
    }

} catch (e) {
    console.error('Error reading index.html:', e.message);
}
