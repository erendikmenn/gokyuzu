"""Most storeys of a building without a height, by what it is or whose ground it stands on. ESTIMATE.

storeys.py takes a building nobody described for a home. A café, a school, the keeper's house in a park and the tea garden of a
cemetery are often drawn as building=yes too, and came out as towers. Blocks of flats, hotels and offices that are tagged as such
keep their height wherever they stand.
"""
import shapely as sh
from shapely import STRtree

HIGH = {'apartments', 'residential', 'dormitory', 'hotel', 'office'}
OF = [(2, 'amenity', {'cafe', 'restaurant', 'fast_food', 'bar', 'pub', 'nightclub', 'ice_cream', 'biergarten', 'fuel', 'toilets', 'marketplace',
                      'kindergarten', 'childcare', 'shelter', 'car_wash', 'fire_station', 'grave_yard', 'public_bath'}),
      (2, 'tourism', {'information', 'picnic_site', 'viewpoint', 'attraction', 'camp_site', 'artwork'}),
      (2, 'building', {'cafe', 'restaurant', 'pavilion', 'cemevi', 'bath', 'kindergarten', 'supermarket', 'fire_station', 'kiosk', 'cowshed', 'barn',
                       'stable', 'sty', 'farm', 'farm_auxiliary', 'shed', 'garage', 'garages', 'hut', 'cabin', 'bungalow', 'greenhouse', 'toilets'}),
      (2, 'shop', {'supermarket', 'car', 'car_repair', 'tyres', 'doityourself', 'wholesale', 'fuel', 'kiosk', 'garden_centre', 'farm'}),
      (3, 'building', {'house', 'detached', 'semidetached_house', 'villa', 'terrace', 'train_station', 'transportation', 'sports_centre',
                       'sports_hall', 'warehouse', 'hangar'}),
      (3, 'man_made', {'storage_tank', 'water_works', 'wastewater_plant', 'pumping_station', 'reservoir_covered'}),
      (3, 'amenity', {'community_centre', 'arts_centre', 'library', 'social_centre', 'theatre', 'cinema', 'events_venue', 'conference_centre',
                      'exhibition_centre', 'place_of_worship', 'bus_station', 'police', 'post_office', 'food_court', 'prison'}),
      (3, 'tourism', {'museum', 'gallery'}),
      (3, 'historic', None), (3, 'leisure', None),
      (4, 'amenity', {'school', 'college', 'prep_school', 'townhall', 'courthouse', 'public_building', 'social_facility', 'clinic',
                      'studio'}),
      (4, 'building', {'school', 'retail', 'military', 'clinic'}), (4, 'shop', {'mall', 'department_store', 'furniture'}),
      (4, 'man_made', {'works', 'observatory'}),
      (6, 'amenity', {'parking'}), (6, 'building', {'parking'}),
      (7, 'amenity', {'hospital', 'university'}), (7, 'building', {'hospital', 'university', 'college', 'public', 'civic', 'government'}),
      (8, 'building', {'commercial'})]
OLD = ('hamam', 'medrese', 'bedesten', 'türbe', 'kervansaray', 'imaret')            # by name, unless it is a hotel; 2 storeys
GROUND = [(2, 'leisure', {'park', 'garden', 'playground', 'golf_course', 'pitch', 'miniature_golf', 'dog_park'}),
          (2, 'tourism', {'zoo', 'theme_park', 'picnic_site', 'camp_site'}), (2, 'landuse', {'cemetery', 'recreation_ground'}),
          (2, 'amenity', {'grave_yard', 'kindergarten'}), (2, 'historic', {'archaeological_site', 'ruins', 'castle', 'fort'}),
          (3, 'leisure', {'sports_centre', 'stadium', 'marina'}),
          (4, 'amenity', {'school', 'place_of_worship', 'police'}), (4, 'landuse', {'military', 'religious'}),
          (7, 'amenity', {'university', 'college', 'hospital', 'clinic'}), (7, 'landuse', {'education'})]
WIDE = 400                                          # m²; a larger house on ground of 2 storeys may have one more


def most(tags, rules=OF):
    """Storeys of the first rule that fits, or None."""
    for n, key, values in rules:
        if key in tags and tags[key] != 'no' and (values is None or tags[key] in values):
            return n


def is_mosque(tags, city):
    """A cemevi is tagged like a mosque, but has no minaret."""
    return city.is_mosque_tags(tags) and tags.get('building') != 'cemevi' and 'cemevi' not in tags.get('name', '').replace('İ', 'i').lower()


def limit(rows, grounds):
    """Sets `most` on the rows that have one; grounds = [(storeys, polygon)]."""
    for b in rows:
        if b['tags'].get('building') not in HIGH:
            b['most'] = most(b['tags'])
            name = b['tags'].get('name', '').replace('İ', 'i').replace('I', 'ı').lower()
            if any(w in name for w in OLD) and 'apart' not in name and not {'tourism', 'shop', 'office'} & b['tags'].keys():
                b['most'] = min(b['most'] or 2, 2)
    if not grounds or not rows:
        return
    for k, j in zip(*STRtree([g for _, g in grounds]).query(sh.points([(b['cx'], b['cz']) for b in rows]), predicate='intersects').tolist()):
        b = rows[k]
        if b['tags'].get('building') not in HIGH:
            n = grounds[j][0] + (grounds[j][0] == 2 and b['area'] > WIDE)
            b['most'] = min(b.get('most') or n, n)
