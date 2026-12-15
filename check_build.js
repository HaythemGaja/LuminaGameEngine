
import fs from 'fs';

// Base derivada do vite.config.js (fonte única): antes '/lumina/' era
// hardcoded aqui E no config, e qualquer check falho ainda exitava 0 —
// um CI verde não significava build certo.
let baseEsperada = '/lumina/';
try {
    const cfg = fs.readFileSync('vite.config.js', 'utf8');
    const m = cfg.match(/base:\s*'([^']+)'/) || cfg.match(/base:\s*"([^"]+)"/);
    if (m) baseEsperada = m[1];
} catch (e) {
    console.log('Aviso: não foi possível ler vite.config.js para derivar a base:', e.message);
}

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
        if (bundleScript.startsWith(baseEsperada)) {
            console.log('PASS: Script path is EXPLICIT SUBDIRECTORY');
        } else {
            console.log('FAIL: Script path is NOT under ' + baseEsperada);
            process.exitCode = 1;
        }
    } else {
        console.log('FAIL: No script src found in dist/index.html');
        process.exitCode = 1;
    }

    // Check for css link (idem: o CSS do bundle Vite)
    const cssHrefs = [...html.matchAll(/<link[^>]+href=["']([^"']+)["']/g)].map(m => m[1]);
    const bundleCss = cssHrefs.find(h => h.includes('build-assets/')) || cssHrefs[0];
    if (bundleCss) {
        console.log('CSS source:', bundleCss);
        if (bundleCss.startsWith(baseEsperada)) {
            console.log('PASS: CSS path is under configured base ' + baseEsperada);
        } else {
            console.log('FAIL: CSS path is NOT under ' + baseEsperada);
            process.exitCode = 1;
        }
    } else {
        console.log('FAIL: No CSS link found in dist/index.html');
        process.exitCode = 1;
    }

} catch (e) {
    console.error('Error reading index.html:', e.message);
    process.exitCode = 1;
}
