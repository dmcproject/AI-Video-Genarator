export interface SampleReferenceImage {
  id: string;
  title: string;
  subtitle: string;
  imageUrl: string;
  suggestedMotionPrompt: string;
}

export const SAMPLE_REFERENCE_IMAGES: SampleReferenceImage[] = [
  {
    id: 'lighthouse',
    title: 'Coastal Lighthouse',
    subtitle: 'Twilight storm & ocean spray',
    imageUrl: '/src/assets/images/sample_coastal_lighthouse_1797605592113.jpg',
    suggestedMotionPrompt:
      'Slow sweeping aerial drone push toward the lighthouse as ocean waves crash violently against the basalt cliffs, fine sea mist drifting through the warm rotating beacon beam, subtle ambient thunder and crashing surf.',
  },
  {
    id: 'kyoto-alley',
    title: 'Lantern Cobblestone',
    subtitle: 'Rain reflections at night',
    imageUrl: '/src/assets/images/sample_lantern_alley_1797605592123.jpg',
    suggestedMotionPrompt:
      'Gentle forward dolly glide along the rain-slicked cobblestones, paper lanterns swaying softly in a light night breeze while figures with umbrellas walk slowly into the mist, soft footsteps and gentle rainfall audio.',
  },
  {
    id: 'alpine-viaduct',
    title: 'Alpine Express',
    subtitle: 'Sunrise stone viaduct',
    imageUrl: '/src/assets/images/sample_alpine_viaduct_1797605594395.jpg',
    suggestedMotionPrompt:
      'Smooth tracking shot paralleling the vintage express train as white steam billows into golden sunrise light across the misty valley, distant mountain peaks glowing warmly, rhythmic rail clatter and crisp morning wind.',
  },
];

export const TEXT_PROMPT_TEMPLATES = [
  {
    label: 'Cinematic Wildlife',
    prompt:
      'A snow leopard moving silently along a jagged Himalayan ridge at dawn, breath visible in frigid air, slow telephoto tracking shot, crisp natural rim lighting, subtle wind whistling across stone.',
  },
  {
    label: 'Architectural Light',
    prompt:
      'Inside a brutalist concrete gallery at golden hour, warm sunlight shafts gliding slowly across travertine floors while dust motes drift through stillness, 35mm anamorphic dolly move, serene ambient cello.',
  },
  {
    label: 'Oceanic Macro',
    prompt:
      'Bioluminescent jellyfish pulsing gracefully through deep midnight ocean water, soft blue and violet luminescence illuminating suspended particles, ultra-smooth underwater glide, deep resonant hydrophone audio.',
  },
];
