<script>
  let { name, size = 20 } = $props();
  const paths = {
    help: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0 M9 9a3 3 0 1 1 4.5 2.6C12.4 12.2 12 12.6 12 14 M12 17h.01',
    logout: 'M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h5 M10 12h11m-5-5 5 5-5 5',
    konto: 'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2',
    kameras: 'M5 6h7a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3 M15 10l7-4v12l-7-4',
    opengym: 'M9 15l6-6m-2-3 2-2a4.25 4.25 0 0 1 6 6l-4 4a4.25 4.25 0 0 1-6 0m0 4-2 2a4.25 4.25 0 0 1-6-6l4-4a4.25 4.25 0 0 1 6 0',
    info: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0 M12 11v5m0-9v.5',
    next: 'M9 6l6 6-6 6',
    done: 'M4 13l5 5L20 6',
    close: 'M6 6l12 12M6 18 18 6',
  };
</script>

<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
  stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d={paths[name]} />
</svg>
