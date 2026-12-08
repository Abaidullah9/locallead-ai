/** Shared catalogue used by both discovery and the UI. */

export interface CategoryOption {
  label: string;
  tags: string[];
}

export const CATEGORY_OPTIONS: CategoryOption[] = [
  {
    label: 'Restaurants & Cafes',
    tags: ['amenity:restaurant', 'amenity:cafe', 'amenity:fast_food', 'shop:bakery'],
  },
  {
    label: 'Clinics & Hospitals',
    tags: ['amenity:clinic', 'amenity:hospital', 'amenity:doctors', 'amenity:dentist'],
  },
  {
    label: 'Pharmacies & Medical Stores',
    tags: ['amenity:pharmacy', 'shop:chemist'],
  },
  {
    label: 'Clothing & Boutiques',
    tags: ['shop:clothes', 'shop:boutique', 'shop:shoes', 'shop:jewelry'],
  },
  {
    label: 'Salons & Spas',
    tags: ['shop:beauty', 'shop:hairdresser', 'leisure:spa'],
  },
  {
    label: 'Gyms & Fitness',
    tags: ['leisure:fitness_centre', 'leisure:sports_centre'],
  },
  {
    label: 'Hotels & Guest Houses',
    tags: ['tourism:hotel', 'tourism:guest_house'],
  },
  {
    label: 'Shops & Retail',
    tags: ['shop:supermarket', 'shop:convenience', 'shop:electronics', 'shop:furniture', 'shop:mall'],
  },
  {
    label: 'Automotive',
    tags: ['shop:car', 'shop:car_repair', 'shop:car_parts'],
  },
  {
    label: 'Real Estate',
    tags: ['office:estate_agent'],
  },
  {
    label: 'Travel Agencies',
    tags: ['shop:travel_agency'],
  },
  {
    label: 'Law Firms',
    tags: ['office:lawyer'],
  },
  {
    label: 'Education & Academies',
    tags: ['amenity:school', 'amenity:college', 'office:educational_institution'],
  },
];

export const CITIES = [
  'Lahore',
  'Karachi',
  'Islamabad',
  'Rawalpindi',
  'Faisalabad',
  'Multan',
  'Peshawar',
  'Quetta',
  'Gujranwala',
  'Sialkot',
  'Hyderabad',
  'Bahawalpur',
  'Sargodha',
  'Abbottabad',
  'Mardan',
  'Sukkur',
  'Larkana',
  'Sheikhupura',
  'Jhelum',
  'Gujrat',
  'Sahiwal',
  'Okara',
  'Rahim Yar Khan',
  'Dera Ghazi Khan',
];

const TAG_LABELS: Record<string, string> = {
  'amenity:restaurant': 'Restaurant',
  'amenity:cafe': 'Cafe',
  'amenity:fast_food': 'Fast food',
  'shop:bakery': 'Bakery',
  'amenity:clinic': 'Clinic',
  'amenity:hospital': 'Hospital',
  'amenity:doctors': 'Doctors',
  'amenity:dentist': 'Dental clinic',
  'amenity:pharmacy': 'Pharmacy',
  'shop:chemist': 'Chemist',
  'shop:clothes': 'Clothing store',
  'shop:boutique': 'Boutique',
  'shop:shoes': 'Shoe store',
  'shop:jewelry': 'Jewellery store',
  'shop:beauty': 'Beauty salon',
  'shop:hairdresser': 'Hairdresser',
  'leisure:spa': 'Spa',
  'leisure:fitness_centre': 'Gym',
  'leisure:sports_centre': 'Sports centre',
  'tourism:hotel': 'Hotel',
  'tourism:guest_house': 'Guest house',
  'shop:supermarket': 'Supermarket',
  'shop:convenience': 'Convenience store',
  'shop:electronics': 'Electronics store',
  'shop:furniture': 'Furniture store',
  'shop:mall': 'Shopping mall',
  'shop:car': 'Car dealer',
  'shop:car_repair': 'Car workshop',
  'shop:car_parts': 'Car parts',
  'office:estate_agent': 'Real estate agency',
  'shop:travel_agency': 'Travel agency',
  'office:lawyer': 'Law firm',
  'amenity:school': 'School',
  'amenity:college': 'College',
  'office:educational_institution': 'Academy',
};

export function tagsForCategory(category: string): string[] {
  const needle = category.toLowerCase();
  const match = CATEGORY_OPTIONS.find(
    (option) =>
      option.label.toLowerCase() === needle ||
      option.label.toLowerCase().includes(needle) ||
      needle.includes(option.label.toLowerCase().split(' ')[0])
  );
  if (match) return match.tags;
  return ['shop:clothes', 'amenity:restaurant', 'amenity:clinic'];
}

export function labelForTag(tag: string): string {
  return TAG_LABELS[tag] || tag.split(':')[1]?.replace(/_/g, ' ') || 'Business';
}
