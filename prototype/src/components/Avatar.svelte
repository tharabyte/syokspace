<script lang="ts">
  import { pilotHue } from '../lib/pilot';
  let { name, size = 28 }: { name: string; size?: number } = $props();
  const hue = $derived(pilotHue(name));
  const initials = $derived(name.split(/\s+/).map((p) => p[0]).join('').slice(0, 2).toUpperCase());
</script>

<span
  class="avatar"
  style="width:{size}px;height:{size}px;font-size:{size * 0.38}px;background:linear-gradient(135deg,hsl({hue} 70% 78%),hsl({hue + 30} 60% 62%))"
>{initials}</span>
