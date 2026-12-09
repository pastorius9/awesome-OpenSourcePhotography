const M = await import('../../src/film2/space/moonsite.js');
const h = (x, z) => M.siteHeight(x, z);
let row = '';
for (let z = -1.0; z <= 1.01; z += 0.25) { row = ''; for (let x = -1.0; x <= 1.01; x += 0.25) row += h(x, z).toFixed(3).padStart(8); console.log('z', z.toFixed(2), row); }
console.log('far:');
for (let z = -400; z <= 401; z += 100) { row = ''; for (let x = -400; x <= 401; x += 100) row += h(x, z).toFixed(2).padStart(8); console.log('z', z, row); }
