/**
 * @module global
 * @description The `g` game object: global state (clock, current room, notification queues, saves)
 * and the small helpers the legacy engine shares (dice tables, random helpers, text and CSS helpers).
 *
 * `$`, `gv`, `char`, `sstat` and `cl` still live in the legacy scripts (src/legacy) and are read from
 * the global scope when a function runs, not when this module is imported (see src/types/legacy-globals.d.ts).
 */

/* global gv, char, sstat, cl */

/** @typedef {{ roomID: number, name: string, image: string, nightImage?: string, houseID: number, btn: string }} Room */
/** @typedef {{ roomID: number, display: string, access: boolean, darkAccess: boolean, left: number, top: number, width: number, height: number, img: string, night: string, map: number }} RoomMapEntry */
/** @typedef {{ selector: string, notice: string, fadeIn: number, fadeOut: number, delay: number }} NoticeConfig */

const START_DATE = new Date(2012, 0, 1, 0, 0, 0, 0);
const START_ROOM_ID = 7;
const START_MINUTES = 425; // 07:05
const FALLBACK_ROOM_INDEX = 8;
const MAX_QUEUED_NOTICES = 3;
const MAX_NOTICE_HISTORY = 20;
const DESIGN_WIDTH = 1920;
const DESIGN_HEIGHT = 1080;
const LEFT_MENU_WIDTH = 300;
const MS_PER_MINUTE = 1000 * 60;
const MS_PER_DAY = MS_PER_MINUTE * 60 * 24;

// Base font size (game px) by size key.
const DEFAULT_FONT_SIZE = 24;
const FONT_SIZES = new Map([['s', 16], ['l', 64], ['super', 128]]);

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// Chance (in %) to win a duel, from the score difference (mine - theirs) -12 to 11.
// Below -12 it is 100, above 11 it is 0. A single roll uses the same table shifted by 18.
const DICE_ROLL_TABLE = [
  99, 99, 99, 99, // -12 .. -9 (6 or greater dice roll)
  98, 96, 94, 90, 84, 77, 69, 60, // -8 .. -1
  50, // 0 (18 total dice rolls)
  39, 30, 22, 15, 9, 5, 3, 1, 1, 1, 1, // 1 .. 11
];
const DICE_TABLE_MIN = -12;
const DICE_TABLE_MAX = DICE_TABLE_MIN + DICE_ROLL_TABLE.length - 1;
const SINGLE_ROLL_OFFSET = 18;

// Minimum percentage (exclusive) for each grade, best first.
/** @type {[number, string][]} */
const GRADES = [
  [96, 'A+'], [93, 'A'], [89, 'A-'],
  [86, 'B+'], [83, 'B'], [79, 'B-'],
  [76, 'C+'], [73, 'C'], [69, 'C-'],
  [66, 'D+'], [63, 'D'], [59, 'D-'],
];

/** @type {Room[]} */
const ROOMS = [
  { roomID: 0, name: 'Map', image: 'map/map1.jpg', nightImage: 'map/map1_night.jpg', houseID: 0, btn: 'roomBtn_000.png' },
  { roomID: 1, name: 'Start', image: '1_startScreen/1_startscreen.webp', nightImage: '1_startScreen/1_startscreen.webp', houseID: -1, btn: 'roomBtn_-1.png' },
  { roomID: 2, name: 'Help', image: '2_info/2_infoScreen.png', nightImage: '2_info/2_infoScreen.png', houseID: -1, btn: 'roomBtn_-1.png' },
  { roomID: 3, name: 'Check', image: '2_info/2_infoScreen.png', nightImage: '2_info/2_infoScreen.png', houseID: -1, btn: 'roomBtn_-1.png' },

  { roomID: 4, name: 'Lola Massage', image: '4_lolamassage/bg.jpg', nightImage: '4_lolamassage/bg_night.jpg', houseID: 16, btn: 'roomBtn_7.png' },
  { roomID: 5, name: 'Eva Massage', image: '5_evaMassage/bg.jpg', nightImage: '5_evaMassage/bg_night.jpg', houseID: 16, btn: 'roomBtn_7.png' },
  { roomID: 6, name: 'List', image: '6_computer/bg.jpg', nightImage: '6_computer/bg.jpg', houseID: 16, btn: 'roomBtn_7.png' },
  { roomID: 7, name: 'My Room ALT', image: '7_mainCharRoomAlt/7_mainCharRoomAlt.jpg', nightImage: '7_mainCharRoomAlt/7_mainCharRoomAlt.jpg', houseID: 16, btn: 'roomBtn_7.png' },
  { roomID: 8, name: 'My Wardrobe', image: '8_wardrobe/8_wardrobe.jpg', nightImage: '8_wardrobe/8_wardrobe.jpg', houseID: 16, btn: 'roomBtn_8.png' },
  { roomID: 9, name: 'Computer', image: '9_computer/09_computer.jpg', nightImage: '9_computer/09_computer.jpg', houseID: 16, btn: 'roomBtn_9.png' },
  { roomID: 10, name: 'My Room', image: '10_mainchar/10_bedroom.png', nightImage: '10_mainchar/10_bedroomNight.png', houseID: 16, btn: 'roomBtn_10.png' },
  { roomID: 11, name: '2nd Floor', image: '11_hallway/11_hallway.jpg', nightImage: '11_hallway/11_hallwayNight.jpg', houseID: 16, btn: 'roomBtn_11.png' },
  { roomID: 12, name: 'Bathroom', image: '12_bathroom/12_bathroom.png', nightImage: '12_bathroom/12_bathroom.png', houseID: 16, btn: 'roomBtn_12.png' },
  { roomID: 13, name: '#el# Room', image: '13_sisterRoom/room.jpg', nightImage: '13_sisterRoom/roomNight.jpg', houseID: 16, btn: 'roomBtn_13.png' },
  { roomID: 14, name: "#landlord#'s Bedroom", image: '14_motherRoom/14_motherRoom.jpg', nightImage: '14_motherRoom/14_motherRoomNight.jpg', houseID: 16, btn: 'roomBtn_14.png' },
  { roomID: 15, name: 'Kitchen', image: '15_kitchen/day.jpg', nightImage: '15_kitchen/night.jpg', houseID: 16, btn: 'roomBtn_15.png' },
  { roomID: 16, name: '1st Floor', image: '16_livingRoom/16_downStairs.jpg', nightImage: '16_livingRoom/16_downStairsNight.jpg', houseID: 16, btn: 'roomBtn_16.png' },
  { roomID: 17, name: 'Master Closet', image: '17_motherCloset/017_motherCloset.jpg', nightImage: '17_motherCloset/017_motherCloset.jpg', houseID: 16, btn: 'roomBtn_17.png' },
  { roomID: 18, name: 'Nightstand Drawer', image: '18_bedroomDrawer/018_drawer.jpg', nightImage: '18_bedroomDrawer/018_drawer.jpg', houseID: 16, btn: 'roomBtn_18.png' },
  { roomID: 19, name: 'On Bed', image: '19_layInBed/bg52.jpg', nightImage: '19_layInBed/bg52.jpg', houseID: 16, btn: 'roomBtn_19.png' },
  { roomID: 20, name: 'Dishes', image: '20_dishes/20_dishes.png', nightImage: '20_dishes/20_dishes.png', houseID: 16, btn: 'roomBtn_20.png' },
  { roomID: 21, name: "Mother's Room Spanking", image: '21_motherSpank/021_spankBG.jpg', nightImage: '21_motherSpank/021_spankBG.jpg', houseID: 16, btn: 'roomBtn_21.png' },
  { roomID: 22, name: 'Toilet', image: '22_toilet/a_12.jpg', nightImage: '22_toilet/a_12.jpg', houseID: 10, btn: 'roomBtn_22.png' },
  { roomID: 23, name: 'Truth or Dare', image: '24_spinTheBottle/013_spinBG.jpg', nightImage: '24_spinTheBottle/013_spinBG.jpg', houseID: 16, btn: 'roomBtn_23.png' },
  { roomID: 24, name: 'Spin the Bottle', image: '24_spinTheBottle/013_spinBG.jpg', nightImage: '24_spinTheBottle/013_spinBG.jpg', houseID: 16, btn: 'roomBtn_24.png' },
  { roomID: 25, name: 'Dining Room', image: '25_dining/025_diningRoom.jpg', nightImage: '25_dining/025_diningRoomNight.jpg', houseID: 16, btn: 'roomBtn_25.png' },
  { roomID: 26, name: 'Living Room', image: '26_livingRoom/dayTable.jpg', nightImage: '26_livingRoom/night.jpg', houseID: 16, btn: 'roomBtn_25.png' },
  { roomID: 27, name: 'Mirror', image: '12_bathroom/012_brushTeeth.jpg', nightImage: '12_bathroom/012_brushTeeth.jpg', houseID: 16, btn: 'roomBtn_25.png' },
  { roomID: 28, name: 'Sleep', image: '28_transformation/sleep.jpg', nightImage: '28_transformation/sleep.jpg', houseID: 16, btn: 'roomBtn_25.png' },
  { roomID: 29, name: 'Backyard', image: '29_backyard/bg.jpg', nightImage: '29_backyard/night.jpg', houseID: 29, btn: 'roomBtn_29.png' },
  { roomID: 30, name: '#el# Room Peek', image: '30_peek/bg.jpg', nightImage: '30_peek/bgnight.jpg', houseID: 29, btn: 'roomBtn_29.png' },
  { roomID: 31, name: "#lola#'s Puter", image: '31_puter/bg.jpg', nightImage: '31_puter/bg.jpg', houseID: 16, btn: 'roomBtn_31.png' },
  { roomID: 32, name: '#el# Room', image: '13_sisterRoom/room.jpg', nightImage: '13_sisterRoom/roomNight.jpg', houseID: 16, btn: 'roomBtn_13.png' },

  { roomID: 40, name: "#bigguy#'s Garage", image: '31_puter/bg.jpg', nightImage: '31_puter/bg.jpg', houseID: 40, btn: 'roomBtn_10.png' },
  { roomID: 41, name: "#bigguy#'s Garage", image: '41_garage/bg.jpg', nightImage: '41_garage/bg.jpg', houseID: 40, btn: 'roomBtn_10.png' },

  { roomID: 49, name: 'Train', image: '49_train/bg.webp', nightImage: '49_train/night.webp', houseID: 40, btn: 'roomBtn_10.png' },

  { roomID: 50, name: 'Lobby', image: '50_lobby/50_lobby.jpg', nightImage: '50_lobby/50_lobbynight.jpg', houseID: 50, btn: 'roomBtn_50.png' },
  { roomID: 51, name: "#tiffany#'s Living Room", image: '51_livingRoom/livingroom.jpg', nightImage: '51_livingRoom/livingroom.jpg', houseID: 50, btn: 'roomBtn_51.png' },
  { roomID: 52, name: 'Girly Room', image: '52_myroom/52_myroom.jpg', nightImage: '52_myroom/52_myroom_night.jpg', houseID: 50, btn: 'roomBtn_52.png' },
  { roomID: 53, name: "#candy#'s Room", image: '53_candy/bg.jpg', nightImage: '53_candy/bg.jpg', houseID: 50, btn: 'roomBtn_53.png' },
  { roomID: 54, name: "#tiffany#'s Room", image: '54_tif/tif.jpg', nightImage: '54_tif/tifNight.jpg', houseID: 50, btn: 'roomBtn_54.png' },
  { roomID: 55, name: "#tiffany#'s Hallway", image: '55_hallway/hallway.jpg', nightImage: '55_hallway/hallway.jpg', houseID: 50, btn: 'roomBtn_55.png' },
  { roomID: 56, name: "#tiffany#'s Bathroom", image: '56_bathroom/bathroom.jpg', nightImage: '56_bathroom/bathroom.jpg', houseID: 50, btn: 'roomBtn_56.png' },
  { roomID: 57, name: 'Pussy Palace', image: '57_pussyPalace/bg.jpg', nightImage: '57_pussyPalace/bg.jpg', houseID: 50, btn: 'roomBtn_57.png' },
  { roomID: 58, name: 'Cam Whore', image: '58_camwhore/bg.jpg', nightImage: '58_camwhore/bg.jpg', houseID: 50, btn: 'roomBtn_58.png' },

  { roomID: 75, name: "#bimbo#'s House", image: '75_bimbo/house.jpg', nightImage: '75_bimbo/houseNight.jpg', houseID: 75, btn: 'roomBtn_75.png' },
  { roomID: 76, name: "#bimbo#'s Room", image: '76_bimboRoom/room.jpg', nightImage: '76_bimboRoom/roomNight.jpg', houseID: 75, btn: 'roomBtn_76.png' },
  { roomID: 77, name: "#bimbo#'s Living Room", image: '77_bimboLiving/livingRoom.jpg', nightImage: '77_bimboLiving/livingRoomNight.jpg', houseID: 75, btn: 'roomBtn_76.png' },
  { roomID: 78, name: 'Laundry Room', image: '78_bimbolaundry/bg.jpg', nightImage: '78_bimbolaundry/bg.jpg', houseID: 75, btn: 'roomBtn_78.png' },

  { roomID: 100, name: 'Construction Entrance', image: '100_construction/100_site.jpg', nightImage: '100_construction/100_bg_night.jpg', houseID: 100, btn: 'roomBtn_100.png' },
  { roomID: 101, name: 'Front Office', image: '101_constFrontOffice/101_frontoffice.jpg', nightImage: '101_constFrontOffice/101_frontoffice.jpg', houseID: 100, btn: 'roomBtn_101.png' },
  { roomID: 102, name: "Boss's Office", image: '102_constBoss/102_boss.jpg', nightImage: '102_constBoss/102_boss.jpg', houseID: 100, btn: 'roomBtn_102.png' },
  { roomID: 103, name: 'Work', image: '103_constSite/103_sweep.jpg', nightImage: '103_constSite/103_sweepnight.jpg', houseID: 100, btn: 'roomBtn_103.png' },

  { roomID: 125, name: "Kei's House", image: '125_poker/basement.jpg', nightImage: '125_poker/basement_night.jpg', houseID: 125, btn: 'roomBtn_125.png' },

  { roomID: 150, name: 'Jones Home', image: '150_jones/day.jpg', nightImage: '150_jones/night.jpg', houseID: 150, btn: 'roomBtn_150.png' },
  { roomID: 151, name: 'Jones Ent', image: '151_jones/bg.jpg', nightImage: '151_jones/bg.jpg', houseID: 150, btn: 'roomBtn_151.png' },
  { roomID: 152, name: 'Jones Sitting', image: '152_sittingRoom/bg.jpg', nightImage: '152_sittingRoom/bg.jpg', houseID: 150, btn: 'roomBtn_152.png' },
  { roomID: 153, name: 'Jones Bathroom', image: '153_bathroom/bg.jpg', nightImage: '153_bathroom/bg.jpg', houseID: 150, btn: 'roomBtn_153.png' },
  { roomID: 154, name: 'Jones Dining', image: '154_diningRoom/bg.jpg', nightImage: '154_diningRoom/bg.jpg', houseID: 150, btn: 'roomBtn_154.png' },
  { roomID: 155, name: 'Wander', image: '150_jones/bg.jpg', nightImage: '150_jones/bg.jpg', houseID: 150, btn: 'roomBtn_150.png' },

  { roomID: 170, name: 'Stage', image: '151_jones/runway.jpg', nightImage: '151_jones/runway.jpg', houseID: 203, btn: 'roomBtn_216.png' },
  { roomID: 171, name: 'Glory Hole', image: '216_pinkglory/bg.jpg', nightImage: '216_pinkglory/bg.jpg', houseID: 203, btn: 'roomBtn_216.png' },
  { roomID: 172, name: 'Punishment2', image: '172_punishblack/bg.jpg', nightImage: '172_punishblack/bg.jpg', houseID: 203, btn: 'roomBtn_200.png' },
  { roomID: 173, name: 'Trash Job', image: '173_trash/bg.jpg', nightImage: '173_trash/bg.jpg', houseID: 203, btn: 'roomBtn_200.png' },
  { roomID: 174, name: 'My Room', image: '175_anal/anal0.jpg', nightImage: '175_anal/anal0.jpg', houseID: 203, btn: 'roomBtn_200.png' },
  { roomID: 175, name: 'Anal', image: '175_anal/anal0.jpg', nightImage: '175_anal/anal0.jpg', houseID: 203, btn: 'roomBtn_200.png' },
  { roomID: 176, name: 'Oral', image: '176_oral/oral0.jpg', nightImage: '176_oral/oral0.jpg', houseID: 203, btn: 'roomBtn_200.png' },
  { roomID: 177, name: 'Chastity', image: '177_chastity/bg.jpg', nightImage: '177_chastity/bg.jpg', houseID: 203, btn: 'roomBtn_200.png' },
  { roomID: 178, name: 'Cum', image: '177_chastity/bg.jpg', nightImage: '177_chastity/bg.jpg', houseID: 203, btn: 'roomBtn_200.png' },
  { roomID: 180, name: 'Femininity', image: '180_ballroom/bg.jpg', nightImage: '180_ballroom/bg.jpg', houseID: 203, btn: 'roomBtn_200.png' },
  { roomID: 181, name: 'Black Room', image: '181_black/bg.jpg', nightImage: '181_black/bg.jpg', houseID: 203, btn: 'roomBtn_208.png' },
  { roomID: 182, name: 'Test 1', image: '181_black/bg.jpg', nightImage: '181_black/bg.jpg', houseID: 203, btn: 'roomBtn_208.png' },

  { roomID: 183, name: 'My Whore Room', image: '185_bedroom/bg.webp', nightImage: '185_bedroom/bg.webp', houseID: 203, btn: 'roomBtn_185.png' },
  { roomID: 184, name: 'My Powder Room', image: '184_bathroom/bg.webp', nightImage: '184_bathroom/bg.webp', houseID: 203, btn: 'roomBtn_184.png' },
  { roomID: 185, name: 'My Whore Room', image: '185_bedroom/bg.webp', nightImage: '185_bedroom/bg.webp', houseID: 203, btn: 'roomBtn_185.png' },
  { roomID: 186, name: 'Talent Show', image: '186_talenshow/bg.webp', nightImage: '186_talenshow/bg.webp', houseID: 203, btn: 'roomBtn_186.png' },
  { roomID: 187, name: 'Sissy School', image: '186_talenshow/bg.webp', nightImage: '186_talenshow/bg.webp', houseID: 203, btn: 'roomBtn_186.png' },

  { roomID: 193, name: 'Missy', image: '193_afternoon/cop0.webp', nightImage: '193_afternoon/cop0.webp', houseID: 203, btn: 'roomBtn_200.png' },
  { roomID: 195, name: 'Skill', image: '200_frontOffice/bg.jpg', nightImage: '200_frontOffice/bg.jpg', houseID: 203, btn: 'roomBtn_200.png' },
  { roomID: 196, name: 'Payday', image: '200_frontOffice/bg.jpg', nightImage: '200_frontOffice/bg.jpg', houseID: 203, btn: 'roomBtn_200.png' },
  { roomID: 197, name: 'Sub', image: '200_frontOffice/bg.jpg', nightImage: '200_frontOffice/bg.jpg', houseID: 203, btn: 'roomBtn_200.png' },
  { roomID: 198, name: 'PI Training', image: '198_pi/bg.jpg', nightImage: '198_pi/bg.jpg', houseID: 203, btn: 'roomBtn_200.png' },
  { roomID: 199, name: 'Workout', image: '217_punish/punish1.jpg', nightImage: '217_punish/punish1.jpg', houseID: 203, btn: 'roomBtn_200.png' },
  { roomID: 200, name: 'Missy PI Entrance', image: '200_frontOffice/200_frontOffice.jpg', nightImage: '200_frontOffice/200_frontOffice.jpg', houseID: 203, btn: 'roomBtn_200.png' },
  { roomID: 201, name: "Missy's Bathroom", image: '201_bathroom/bg0.jpg', nightImage: '201_bathroom/bg0.jpg', houseID: 203, btn: 'roomBtn_201.png' },
  { roomID: 202, name: 'Desk Side', image: '202_sideDesk/202_sideDesk.jpg', nightImage: '202_sideDesk/202_sideDesk.jpg', houseID: 203, btn: 'roomBtn_202.png' },
  { roomID: 203, name: 'PI Entrance', image: '203_entrance/203_enter.jpg', nightImage: '203_entrance/203_enter.jpg', houseID: 203, btn: 'roomBtn_203.png' },
  { roomID: 204, name: 'Card Game', image: '204_cardgame/402_bg.jpg', nightImage: '204_cardgame/402_bg.jpg', houseID: 203, btn: 'roomBtn_204.png' },
  { roomID: 205, name: 'Chastity', image: '200_frontOffice/bg.jpg', nightImage: '200_frontOffice/bg.jpg', houseID: 203, btn: 'roomBtn_204.png' },
  { roomID: 206, name: 'Questions', image: '206_questions/white.jpg', nightImage: '206_questions/white.jpg', houseID: 203, btn: 'roomBtn_200.png' },
  { roomID: 207, name: 'Foyer', image: '207_door/bg.jpg', nightImage: '207_door/bg_night.jpg', houseID: 203, btn: 'roomBtn_207.png' },
  { roomID: 208, name: 'Red Room', image: '208_red/red.jpg', nightImage: '208_red/red.jpg', houseID: 203, btn: 'roomBtn_208.png' },
  { roomID: 209, name: 'Basement', image: '209_classroom/bg.jpg', nightImage: '209_classroom/bg.jpg', houseID: 203, btn: 'roomBtn_208.png' },
  { roomID: 210, name: 'Class Selection', image: '210_classSelection/bg.jpg', nightImage: '210_classSelection/bg.jpg', houseID: 203, btn: 'roomBtn_210.png' },
  { roomID: 211, name: 'Waiting Room', image: '211_meeting/bg.jpg', nightImage: '211_meeting/bg.jpg', houseID: 203, btn: 'roomBtn_211.png' },
  { roomID: 212, name: 'Glory Hole', image: '212_gloryhole/bg.jpg', nightImage: '212_gloryhole/bg.jpg', houseID: 203, btn: 'roomBtn_212.png' },
  { roomID: 213, name: 'Lounge', image: '213_pink/bg.jpg', nightImage: '213_pink/bg.jpg', houseID: 203, btn: 'roomBtn_213.png' },
  { roomID: 214, name: 'Game Room', image: '214_pinkgame/bg.jpg', nightImage: '214_pinkgame/bg.jpg', houseID: 203, btn: 'roomBtn_214.png' },
  { roomID: 215, name: 'Whore Hallway', image: '215_pinkroom/bg.jpg', nightImage: '215_pinkroom/bg.jpg', houseID: 203, btn: 'roomBtn_215.png' },
  { roomID: 216, name: 'Glory Hole', image: '216_pinkglory/bg.jpg', nightImage: '216_pinkglory/bg.jpg', houseID: 203, btn: 'roomBtn_216.png' },
  { roomID: 217, name: 'Punishment', image: '217_punish/punish1.jpg', nightImage: '217_punish/punish1.jpg', houseID: 203, btn: 'roomBtn_217.png' },
  { roomID: 218, name: 'Masturbate', image: '218_masturbate/desk.jpg', nightImage: '218_masturbate/desk.jpg', houseID: 203, btn: 'roomBtn_217.png' },
  { roomID: 219, name: 'Data Entry', image: '219_dataEntry/bg.jpg', nightImage: '219_dataEntry/bg.jpg', houseID: 203, btn: 'roomBtn_219.png' },
  { roomID: 220, name: 'Clean Bathroom', image: '201_bathroom/bg0.jpg', nightImage: '201_bathroom/bg0.jpg', houseID: 203, btn: 'roomBtn_201.png' },
  { roomID: 221, name: 'Reception', image: '221_recip/bg.jpg', nightImage: '221_recip/bg.jpg', houseID: 203, btn: 'roomBtn_203.png' },
  { roomID: 222, name: 'Errands', image: '200_frontOffice/bg.jpg', nightImage: '200_frontOffice/bg.jpg', houseID: 203, btn: 'roomBtn_200.png' },
  { roomID: 223, name: 'Cross Dress', image: '200_frontOffice/bg.jpg', nightImage: '200_frontOffice/bg.jpg', houseID: 203, btn: 'roomBtn_200.png' },
  { roomID: 224, name: 'Lunch', image: '203_entrance/default.jpg', nightImage: '203_entrance/default.jpg', houseID: 203, btn: 'roomBtn_219.png' },

  { roomID: 225, name: 'Alley', image: '225_sewer/day.jpg', nightImage: '225_sewer/night.jpg', houseID: 225, btn: 'roomBtn_225.png' },
  { roomID: 226, name: 'Sewer', image: '2_info/2_infoScreen.png', nightImage: '2_info/2_infoScreen.png', houseID: 225, btn: 'roomBtn_225.png' },
  { roomID: 227, name: 'Fight', image: '227_fight/welcome.jpg', nightImage: '227_fight/welcome.jpg', houseID: 225, btn: 'roomBtn_225.png' },
  { roomID: 228, name: 'Sewer Entrance', image: '225_sewer/sewer.jpg', nightImage: '225_sewer/sewer.jpg', houseID: 225, btn: 'roomBtn_225.png' },

  { roomID: 250, name: 'Naked Beaver Diner', image: '250_beaver/250_beaver.jpg', nightImage: '250_beaver/250_beaver.jpg', houseID: 250, btn: 'roomBtn_250.png' },
  { roomID: 251, name: 'Back Office', image: '251_office/office.jpg', nightImage: '251_office/office.jpg', houseID: 250, btn: 'roomBtn_251.png' },
  { roomID: 252, name: 'Naked Beaver Diner', image: '252_waitress/250_beaver.jpg', nightImage: '252_waitress/250_beaver.jpg', houseID: 250, btn: 'roomBtn_250.png' },

  { roomID: 300, name: 'First Floor', image: '300_apartment/bg.jpg', nightImage: '300_apartment/bg.jpg', houseID: 300, btn: 'roomBtn_300.png' },
  { roomID: 301, name: 'Living Room', image: '301_living/bg.jpg', nightImage: '301_living/bg.jpg', houseID: 300, btn: 'roomBtn_301.png' },
  { roomID: 303, name: 'Fourth Floor', image: '303_secondFloor/bg.jpg', nightImage: '303_secondFloor/bg.jpg', houseID: 300, btn: 'roomBtn_303.png' },
  { roomID: 304, name: 'Room 302', image: '304_room202/livingroom.jpg', nightImage: '304_room202/livingroom.jpg', houseID: 300, btn: 'roomBtn_303.png' },

  { roomID: 310, name: 'Second Floor', image: '310_secondfloor/bg.jpg', nightImage: '310_secondfloor/bg.jpg', houseID: 300, btn: 'roomBtn_303.png' },
  { roomID: 314, name: 'Third Floor', image: '314_thirdFloor/bg.jpg', nightImage: '314_thirdFloor/bg.jpg', houseID: 300, btn: 'roomBtn_303.png' },

  { roomID: 315, name: "#janice#'s House", image: '315_girlfriend/bg.jpg', nightImage: '315_girlfriend/bg_night.jpg', houseID: 300, btn: 'roomBtn_315.png' },
  { roomID: 316, name: "#janice#'s Living Room", image: '316_livingroom/bg.jpg', nightImage: '316_livingroom/bg.jpg', houseID: 300, btn: 'roomBtn_316.png' },
  { roomID: 317, name: "#janice#'s Kitchen", image: '317_janiceKitchen/kitchen.jpg', nightImage: '317_janiceKitchen/kitchen.jpg', houseID: 300, btn: 'roomBtn_317.png' },
  { roomID: 318, name: "#janice#'s Bedroom", image: '318_janiceBedroom/bg.jpg', nightImage: '318_janiceBedroom/bg.jpg', houseID: 300, btn: 'roomBtn_318.png' },
  { roomID: 319, name: "#janice#'s Backyard", image: '319_backyard/bg.jpg', nightImage: '319_backyard/bgnight.jpg', houseID: 300, btn: 'roomBtn_319.png' },
  { roomID: 320, name: "#janice#'s Bathroom", image: '320_bathroom/bg.jpg', nightImage: '320_bathroom/bgnight.jpg', houseID: 300, btn: 'roomBtn_320.png' },
  { roomID: 321, name: "#janice#'s Webcam", image: '321_whorechat/bg.jpg', nightImage: '321_whorechat/bg.jpg', houseID: 300, btn: 'roomBtn_316.png' },
  { roomID: 322, name: "#janice#'s Living Room", image: '316_livingroom/bg.jpg', nightImage: '316_livingroom/bg.jpg', houseID: 300, btn: 'roomBtn_316.png' },
  { roomID: 323, name: "#janice#'s Living Room", image: '316_livingroom/bg.jpg', nightImage: '316_livingroom/bg.jpg', houseID: 300, btn: 'roomBtn_316.png' },
  { roomID: 324, name: "#janice#'s Living Room", image: '316_livingroom/bg.jpg', nightImage: '316_livingroom/bg.jpg', houseID: 300, btn: 'roomBtn_316.png' },

  { roomID: 325, name: 'Farm', image: '325_farm/bg.jpg', nightImage: '325_farm/bg_night.jpg', houseID: 325, btn: 'roomBtn_325.png' },
  { roomID: 326, name: 'Stable', image: '326_stable/bg1.jpg', nightImage: '326_stable/bg1.jpg', houseID: 325, btn: 'roomBtn_326.png' },
  { roomID: 327, name: 'Milking', image: '327_milking/milkparlor.jpg', nightImage: '327_milking/milkparlor.jpg', houseID: 325, btn: 'roomBtn_327.png' },
  { roomID: 328, name: 'Ranch', image: '328_farm/meadowbg.webp', nightImage: '328_farm/meadowbg.webp', houseID: 325, btn: 'roomBtn_327.png' },
  { roomID: 329, name: 'Stable', image: '329_barn/bg.webp', nightImage: '329_barn/bg.webp', houseID: 325, btn: 'roomBtn_326.png' },
  { roomID: 330, name: 'Farm', image: '329_barn/bg.webp', nightImage: '329_barn/bg.webp', houseID: 325, btn: 'roomBtn_326.png' },

  { roomID: 350, name: 'Sperm Bank', image: '350_spermBank/350_spermbank.jpg', nightImage: '350_spermBank/350_spermbank.jpg', houseID: 350, btn: 'roomBtn_350.png' },
  { roomID: 351, name: 'My First Sissygasm', image: '351_spermJackoff/wallBg.jpg', nightImage: '351_spermJackoff/wallBg.jpg', houseID: 350, btn: 'roomBtn_350.png' },
  { roomID: 352, name: "Jack 'Em", image: '352_jackoff/bg.jpg', nightImage: '352_jackoff/bg.jpg', houseID: 350, btn: 'roomBtn_352.png' },
  { roomID: 353, name: 'Mascot', image: '353_mascot/bg.jpg', nightImage: '353_mascot/bg.jpg', houseID: 350, btn: 'roomBtn_352.png' },
  { roomID: 354, name: 'Break Room', image: '352_jackoff/waitroom.jpg', nightImage: '352_jackoff/waitroom.jpg', houseID: 350, btn: 'roomBtn_352.png' },

  { roomID: 375, name: 'Mascot', image: '375_cop/bg.jpg', nightImage: '375_cop/bg.jpg', houseID: 375, btn: 'roomBtn_375.png' },
  { roomID: 376, name: 'Jail', image: '376_jail/welcome.webp', nightImage: '376_jail/welcome.webp', houseID: 375, btn: 'roomBtn_375.png' },

  { roomID: 400, name: 'Mall', image: '400_mall/400_mall_bg.jpg', nightImage: '400_mall/400_mall_bg.jpg', houseID: 400, btn: 'roomBtn_400.png' },
  { roomID: 401, name: 'Purchase', image: '401_purchase/401_buy.jpg', nightImage: '401_purchase/401_buy.jpg', houseID: 400, btn: 'roomBtn_401.png' },
  { roomID: 402, name: 'Popular Girl', image: '402_mens/interior.jpg', nightImage: '402_mens/interior.jpg', houseID: 400, btn: 'roomBtn_402.png' },
  { roomID: 403, name: 'Saucy', image: '403_saucy/403_saucy.jpg', nightImage: '403_saucy/403_saucy.jpg', houseID: 400, btn: 'roomBtn_402.png' },
  { roomID: 404, name: "Spanky's", image: '404_spankys/404_bodega.jpg', nightImage: '404_spankys/404_bodega.jpg', houseID: 404, btn: 'roomBtn_404.png' },
  { roomID: 405, name: 'Reds', image: '405_reds/405_stylist.jpg', nightImage: '405_reds/405_stylist.jpg', houseID: 400, btn: 'roomBtn_402.png' },
  { roomID: 406, name: 'I Like Your Eyes', image: '406_eyes/bg.jpg', nightImage: '406_eyes/bg.jpg', houseID: 400, btn: 'roomBtn_402.png' },
  { roomID: 407, name: "Sappho's Makeup", image: '407_makeup/bg.jpg', nightImage: '407_makeup/bg.jpg', houseID: 400, btn: 'roomBtn_407.png' },
  { roomID: 408, name: "Stormy's", image: '408_tattoo/bg.jpg', nightImage: '408_tattoo/bgNight.jpg', houseID: 400, btn: 'roomBtn_408.png' },

  { roomID: 450, name: 'Park Entrance', image: '450_park/450_bg.jpg', nightImage: '450_park/450_bg_night.jpg', houseID: 450, btn: 'roomBtn_450.png' },
  { roomID: 451, name: "Men's Room", image: '451_parkMensRoom/mensroom.jpg', nightImage: '451_parkMensRoom/mensroom.jpg', houseID: 450, btn: 'roomBtn_451.png' },
  { roomID: 452, name: "Women's Room", image: '452_parkWomansRoom/bathroom.jpg', nightImage: '452_parkWomansRoom/bathroom.jpg', houseID: 450, btn: 'roomBtn_452.png' },
  { roomID: 453, name: 'Stall', image: '453_stall/453_stall.png', houseID: 450, btn: 'roomBtn_453.png' },
  { roomID: 454, name: 'Glory Hole', image: '454_gHole/454_gHole.png', nightImage: '454_gHole/454_gHole.png', houseID: 450, btn: 'roomBtn_454.png' },
  { roomID: 456, name: 'Park Bench', image: '456_bench/456_bg.jpg', nightImage: '456_bench/456_bg_night.jpg', houseID: 450, btn: 'roomBtn_454.png' },
  { roomID: 460, name: 'Forest Path', image: '460_parkRun/path1.jpg', nightImage: '460_parkRun/path1Night.jpg', houseID: 450, btn: 'roomBtn_460.png' },
  { roomID: 461, name: 'Run', image: '461_run/path2.jpg', nightImage: '461_run/path2Night.jpg', houseID: 450, btn: 'roomBtn_461.png' },
  { roomID: 475, name: 'Wander', image: '475_fight/475_path_1.jpg', nightImage: '475_fight/475_path_1.jpg', houseID: 450, btn: 'roomBtn_475.png' },
  { roomID: 476, name: 'Cabin', image: '476_cabin/bg.jpg', nightImage: '476_cabin/bg_night.jpg', houseID: 450, btn: 'roomBtn_475.png' },
  { roomID: 477, name: 'Cottage', image: '477_cottage/bg1.jpg', nightImage: '477_cottage/bg1_n.jpg', houseID: 450, btn: 'roomBtn_477.png' },

  { roomID: 478, name: 'Cave Kitchen', image: '478_kitchen/bg.webp', nightImage: '478_kitchen/bgnight.webp', houseID: 480, btn: 'roomBtn_478.png' },
  { roomID: 479, name: 'Cave Hall', image: '479_hall/bg.jpg', nightImage: '479_hall/bg_night.webp', houseID: 480, btn: 'roomBtn_479.png' },
  { roomID: 480, name: 'Cave Throne', image: '480_throne/bg.jpg', nightImage: '480_throne/bg.jpg', houseID: 480, btn: 'roomBtn_480.png' },
  { roomID: 481, name: 'Cave Bedroom', image: '481_bedroom/bg.webp', nightImage: '481_bedroom/bg.webp', houseID: 480, btn: 'roomBtn_481.png' },
  { roomID: 482, name: 'Cave Bathroom', image: '482_bathroom/bg.webp', nightImage: '482_bathroom/bg.webp', houseID: 480, btn: 'roomBtn_481.png' },

  { roomID: 483, name: 'Den Entrance', image: '483_cave/bg.jpg', nightImage: '483_cave/bg_night.jpg', houseID: 480, btn: 'roomBtn_483.png' },
  { roomID: 484, name: "Wolf's Den", image: '483_cave/cave0.jpg', nightImage: '483_cave/cave0.jpg', houseID: 480, btn: 'roomBtn_483.png' },
  { roomID: 485, name: 'Seller', image: '485_seller/bg.webp', nightImage: '485_seller/bg.webp', houseID: 480, btn: 'roomBtn_483.png' },
  { roomID: 486, name: 'Dozen Degrading Doors', image: '486_game/bg0.webp', nightImage: '486_game/bg0.webp', houseID: 480, btn: 'roomBtn_483.png' },
  { roomID: 487, name: 'Cult Castle', image: '487_castle/bg.webp', nightImage: '487_castle/bgn.webp', houseID: 480, btn: 'roomBtn_483.png' },
  { roomID: 488, name: "Morgan's Cabin", image: '488_cabin/bg.webp', nightImage: '488_cabin/bg_n.webp', houseID: 480, btn: 'roomBtn_483.png' },
  { roomID: 489, name: 'Fast Travel', image: '488_cabin/bg.webp', nightImage: '488_cabin/bg_n.webp', houseID: 480, btn: 'roomBtn_483.png' },

  { roomID: 500, name: "#zoey#'s House", image: '500_jada/500_zoeyHouseDay.jpg', nightImage: '500_jada/500_zoeyHouseNight.jpg', houseID: 500, btn: 'roomBtn_500.png' },
  { roomID: 501, name: "#zoey#'s Living Room", image: '501_jadaGame/501_game.jpg', nightImage: '501_jadaGame/501_game.jpg', houseID: 500, btn: 'roomBtn_501.png' },
  { roomID: 502, name: "#zoey#'s Bedroom", image: '502_bedroom/bedroom.jpg', nightImage: '502_bedroom/bedroomnight.jpg', houseID: 500, btn: 'roomBtn_501.png' },
  { roomID: 503, name: "#zoey#'s Bathroom", image: '503_bathroom/bathroom.jpg', nightImage: '503_bathroom/bathroom.jpg', houseID: 500, btn: 'roomBtn_503.png' },

  { roomID: 525, name: 'Caravaggio', image: '525_entrance/bg.jpg', nightImage: '525_entrance/bgNight.jpg', houseID: 525, btn: 'roomBtn_500.png' },
  { roomID: 526, name: 'Caravaggio', image: '526_bar/bg.jpg', nightImage: '526_bar/bg.jpg', houseID: 525, btn: 'roomBtn_526.png' },
  { roomID: 527, name: 'Caravaggio Toilet', image: '527_bathroom/bg.jpg', nightImage: '527_bathroom/bg.jpg', houseID: 525, btn: 'roomBtn_527.png' },

  { roomID: 550, name: 'Gym Front Desk', image: '550_gymFront/entrance.jpg', nightImage: '550_gymFront/entrance.jpg', houseID: 550, btn: 'roomBtn_550.png' },
  { roomID: 551, name: 'Gym', image: '551_gymInside/551_gym.jpg', nightImage: '551_gymInside/551_gym.jpg', houseID: 550, btn: 'roomBtn_551.png' },
  { roomID: 552, name: "Boys' Locker", image: '552_boy/lockeroom.jpg', nightImage: '552_boy/lockeroom.jpg', houseID: 550, btn: 'roomBtn_552.png' },
  { roomID: 553, name: "Girls' Locker", image: '553_girl/553_girl.jpg', nightImage: '553_girl/553_girl.jpg', houseID: 550, btn: 'roomBtn_553.png' },
  { roomID: 554, name: 'Gym Shower', image: '554_shower/552_shower.jpg', nightImage: '554_shower/552_shower.jpg', houseID: 550, btn: 'roomBtn_554.png' },
  { roomID: 555, name: 'Back Gym', image: '555_backgym/gym.jpg', nightImage: '555_backgym/gym.jpg', houseID: 550, btn: 'roomBtn_555.png' },
  { roomID: 556, name: 'Spar Training', image: '555_backgym/ring.jpg', nightImage: '555_backgym/ring.jpg', houseID: 550, btn: 'roomBtn_555.png' },

  { roomID: 575, name: 'Sausage', image: '575_fastfood/bg.jpg', nightImage: '575_fastfood/bg.jpg', houseID: 575, btn: 'roomBtn_575.png' },

  { roomID: 585, name: 'Living Room', image: '585_livingRoom/bg.jpg', nightImage: '585_livingRoom/bg.jpg', houseID: 575, btn: 'roomBtn_585.png' },
  { roomID: 586, name: 'Kitchen', image: '586_kitchen/bg.jpg', nightImage: '586_kitchen/bg.jpg', houseID: 575, btn: 'roomBtn_586.png' },
  { roomID: 587, name: 'Bathroom', image: '587_bathroom/bg.jpg', nightImage: '587_bathroom/bg.jpg', houseID: 575, btn: 'roomBtn_587.png' },
  { roomID: 588, name: "Doofus's Room", image: '588_doofus/bg.jpg', nightImage: '588_doofus/bg.jpg', houseID: 575, btn: 'roomBtn_588.png' },
  { roomID: 589, name: "Liam's Room", image: '589_liam/bg.jpg', nightImage: '589_liam/bg.jpg', houseID: 575, btn: 'roomBtn_589.png' },

  { roomID: 600, name: 'Strip Club', image: '600_body/bg.jpg', nightImage: '600_body/bg.jpg', houseID: 600, btn: 'roomBtn_600.png' },
  { roomID: 601, name: 'Dance Stage', image: '601_dance/bg.jpg', nightImage: '601_dance/bg.jpg', houseID: 600, btn: 'roomBtn_601.png' },
  { roomID: 602, name: 'Strip Club', image: '602_backroom/bg.jpg', nightImage: '602_backroom/bg.jpg', houseID: 600, btn: 'roomBtn_600.png' },

  { roomID: 625, name: 'Carnival', image: '625_fair/bg.jpg', nightImage: '625_fair/bg_n.jpg', houseID: 600, btn: 'roomBtn_625.png' },
  { roomID: 626, name: 'Ferris Wheel', image: '626_ferris/bg.jpg', nightImage: '626_ferris/bg_n.jpg', houseID: 625, btn: 'roomBtn_626.png' },
  { roomID: 627, name: 'Kabong', image: '627_bong/bg.jpg', nightImage: '627_bong/bg_n.jpg', houseID: 625, btn: 'roomBtn_627.png' },
  { roomID: 628, name: 'Ball Toss', image: '628_throw/bg.jpg', nightImage: '628_throw/bg_n.jpg', houseID: 625, btn: 'roomBtn_628.png' },

  { roomID: 650, name: "Toys 'n Us", image: '650_toyStore/650_front.jpg', nightImage: '650_toyStore/650_front.jpg', houseID: 650, btn: 'roomBtn_650.png' },
  { roomID: 651, name: "T'n U Hallway", image: '651_wackHallway/651_hallway.jpg', nightImage: '651_wackHallway/651_hallway.jpg', houseID: 650, btn: 'roomBtn_651.png' },
  { roomID: 661, name: 'Peephole', image: '661_peephole/661_backroom.jpg', nightImage: '661_peephole/661_backroom.jpg', houseID: 650, btn: 'roomBtn_661.png' },

  { roomID: 700, name: 'Waiting Room', image: '700_waitingroom/waitingroom.jpg', nightImage: '700_waitingroom/night.jpg', houseID: 700, btn: 'roomBtn_700.png' },
  { roomID: 701, name: 'Hospital Room', image: '701_hospitalroom/wake0.jpg', nightImage: '701_hospitalroom/wake0.jpg', houseID: 700, btn: 'roomBtn_701.png' },

  { roomID: 725, name: 'Bar', image: '725_club/club.jpg', nightImage: '725_club/club.jpg', houseID: 725, btn: 'roomBtn_725.png' },
  { roomID: 726, name: 'Dance Floor', image: '726_dance/dance.jpg', nightImage: '726_dance/dance.jpg', houseID: 725, btn: 'roomBtn_726.png' },
  { roomID: 727, name: 'Club Bathroom', image: '727_bathroom/bg.jpg', nightImage: '727_bathroom/bg.jpg', houseID: 725, btn: 'roomBtn_726.png' },
  { roomID: 728, name: "River's Apartment", image: '725_club/river0.webp', nightImage: '725_club/river0.webp', houseID: 725, btn: 'roomBtn_726.png' },

  { roomID: 750, name: 'Homeless Camp', image: '750_homeless/bg.jpg', nightImage: '750_homeless/bgNight.jpg', houseID: 750, btn: 'roomBtn_750.png' },
  { roomID: 751, name: 'Fortune Teller', image: '751_crystal/bg.jpg', nightImage: '751_crystal/bg.jpg', houseID: 750, btn: 'roomBtn_751.png' },
  { roomID: 752, name: "Dirty Whore's Tent", image: '752_whore/bg.jpg', nightImage: '752_whore/bg.jpg', houseID: 750, btn: 'roomBtn_752.png' },

  { roomID: 775, name: 'Church', image: '775_church/boy.jpg', nightImage: '775_church/boy.jpg', houseID: 775, btn: 'roomBtn_10.png' },
  { roomID: 776, name: 'Church', image: '776_church/bg.webp', nightImage: '776_church/bg.webp', houseID: 775, btn: 'roomBtn_10.png' },

  { roomID: 800, name: "#ralph#'s House", image: '800_ralph/bg.jpg', nightImage: '800_ralph/bg_night.jpg', houseID: 800, btn: 'roomBtn_800.png' },
  { roomID: 801, name: "#ralph#'s Living Room", image: '801_ralphlivingroom/bg.webp', nightImage: '801_ralphlivingroom/bg.webp', houseID: 800, btn: 'roomBtn_801.png' },
  { roomID: 802, name: "#ralph#'s Bedroom", image: '802_ralphbedroom/bg.webp', nightImage: '802_ralphbedroom/bg.webp', houseID: 800, btn: 'roomBtn_802.png' },
  { roomID: 803, name: "#ralph#'s Parents", image: '803_parentbedroom/bg.webp', nightImage: '803_parentbedroom/bg.webp', houseID: 800, btn: 'roomBtn_803.png' },
  { roomID: 804, name: "#ralph#'s Kitchen", image: '804_kitchen/bg.webp', nightImage: '804_kitchen/bg.webp', houseID: 800, btn: 'roomBtn_804.png' },

  { roomID: 825, name: 'Dirty Lot', image: '825_lot/bg.jpg', nightImage: '825_lot/bg_night.jpg', houseID: 825, btn: 'roomBtn_825.png' },

  { roomID: 875, name: 'Football Field', image: '875_entrance/bg.jpg', nightImage: '875_entrance/bg_night.jpg', houseID: 875, btn: 'roomBtn_875.png' },
  { roomID: 876, name: 'Gym', image: '876_gym/bg.jpg', nightImage: '876_gym/bg.jpg', houseID: 875, btn: 'roomBtn_876.png' },

  { roomID: 900, name: 'College', image: '900_college/bg.jpg', nightImage: '900_college/bg_night.jpg', houseID: 900, btn: 'roomBtn_900.png' },
  { roomID: 901, name: 'Pool', image: '901_pool/pool.jpg', nightImage: '901_pool/pool.jpg', houseID: 901, btn: 'roomBtn_901.png' },
  { roomID: 902, name: "Girls' Swim Locker", image: '902_girl/bg.jpg', nightImage: '902_girl/bg.jpg', houseID: 901, btn: 'roomBtn_902.png' },
  { roomID: 903, name: "Boys' Swim Locker", image: '903_boy/bg.jpg', nightImage: '903_boy/bg.jpg', houseID: 901, btn: 'roomBtn_903.png' },
  { roomID: 904, name: 'Test', image: '904_test/t1.jpg', nightImage: '904_test/t1.jpg', houseID: 901, btn: 'roomBtn_903.png' },
  { roomID: 905, name: 'College Library', image: '905_library/frontDesk.jpg', nightImage: '905_library/frontDesk.jpg', houseID: 901, btn: 'roomBtn_905.png' },

  { roomID: 910, name: 'Licenses', image: '910_gov/bg.jpg', nightImage: '910_gov/910_gov.png', houseID: 911, btn: 'roomBtn_910.png' },
  { roomID: 911, name: 'City Hall', image: '911_cityhall/bg.jpg', nightImage: '911_cityhall/bg.jpg', houseID: 910, btn: 'roomBtn_911.png' },

  { roomID: 949, name: 'Cult Compound', image: '999_phone/black.jpg', nightImage: '999_phone/black.jpg', houseID: 950, btn: 'bg.jpg' },
  { roomID: 950, name: 'Cell', image: '950_cell/cell.jpg', nightImage: '950_cell/cell.jpg', houseID: 950, btn: 'bg.jpg' },
  { roomID: 951, name: 'Box', image: '951_box/box.jpg', nightImage: '951_box/box.jpg', houseID: 950, btn: 'bg.jpg' },
  { roomID: 952, name: 'Hallway', image: '952_hallway/hallway.jpg', nightImage: '952_hallway/hallway.jpg', houseID: 950, btn: 'bg.jpg' },
  { roomID: 953, name: 'Chapel', image: '953_chaple/bg.jpg', nightImage: '953_chaple/bg.jpg', houseID: 950, btn: 'roomBtn_953.png' },
  { roomID: 954, name: 'Torture Room', image: '954_torture/bg.jpg', nightImage: '954_torture/bg.jpg', houseID: 950, btn: 'bg.jpg' },
  { roomID: 955, name: 'Cum Donation', image: '954_torture/bg.jpg', nightImage: '954_torture/bg.jpg', houseID: 950, btn: 'bg.jpg' },
  { roomID: 956, name: 'Science', image: '956_science/bg.webp', nightImage: '956_science/bg.webp', houseID: 950, btn: 'bg.jpg' },
  { roomID: 957, name: 'Work', image: '956_science/bg.webp', nightImage: '956_science/bg.webp', houseID: 950, btn: 'bg.jpg' },
  { roomID: 958, name: 'Dungeon', image: '956_science/bg.webp', nightImage: '956_science/bg.webp', houseID: 950, btn: 'bg.jpg' },

  { roomID: 975, name: 'The End', image: '956_science/bg.webp', nightImage: '956_science/bg.webp', houseID: 950, btn: 'bg.jpg' },
];

/** @type {RoomMapEntry[]} */
const ROOM_MAP_TEMPLATE = [
  { roomID: 16, display: 'My House', access: true, darkAccess: true, left: 1425, top: 399, width: 102, height: 146, img: 'map/10.png', night: 'map/10_night.png', map: 1 },
  { roomID: 29, display: 'Backyard', access: true, darkAccess: true, left: 1353, top: 393, width: 70, height: 158, img: 'map/29.png', night: 'map/29_night.png', map: 1 },
  { roomID: 41, display: "#bigguy#'s Garage", access: true, darkAccess: false, left: 318, top: 518, width: 118, height: 104, img: 'map/40.png', night: 'map/40_night.png', map: 3 },
  { roomID: 48, display: 'Train', access: true, darkAccess: true, left: 438, top: 828, width: 373, height: 200, img: 'map/48.png', night: 'map/48_night.png', map: 3 },
  { roomID: 49, display: 'Train', access: true, darkAccess: true, left: 744, top: 802, width: 373, height: 200, img: 'map/49.png', night: 'map/49_night.png', map: 0 },
  { roomID: 50, display: "#tiffany#'s Place", access: true, darkAccess: true, left: 1665, top: 559, width: 218, height: 319, img: 'map/50.png', night: 'map/50_night.png', map: 1 },
  { roomID: 75, display: "#bimbo#'s Place", access: true, darkAccess: true, left: 895, top: 407, width: 102, height: 122, img: 'map/75.png', night: 'map/75_night.png', map: 1 },
  { roomID: 100, display: 'Construction', access: false, darkAccess: false, left: 1458, top: 0, width: 323, height: 282, img: 'map/100.png', night: 'map/100_night.png', map: 2 },
  { roomID: 125, display: "Kei's", access: true, darkAccess: true, left: 714, top: 435, width: 60, height: 97, img: 'map/125.png', night: 'map/125_night.png', map: 1 },
  { roomID: 150, display: 'Mr. Jones', access: false, darkAccess: false, left: 1643, top: 20, width: 222, height: 211, img: 'map/150.png', night: 'map/150_night.png', map: 1 },
  { roomID: 203, display: "Missy's", access: true, darkAccess: true, left: 1456, top: 263, width: 207, height: 340, img: 'map/203.png', night: 'map/203_night.png', map: 2 },
  { roomID: 225, display: 'Alley', access: true, darkAccess: true, left: 765, top: 760, width: 78, height: 190, img: 'map/225.png', night: 'map/225_night.png', map: 2 },
  { roomID: 250, display: 'Naked Beaver Diner', access: true, darkAccess: true, left: 528, top: 8, width: 234, height: 277, img: 'map/250.png', night: 'map/250_night.png', map: 1 },
  { roomID: 300, display: 'Apartment', access: true, darkAccess: true, left: 836, top: 662, width: 303, height: 309, img: 'map/300.png', night: 'map/300_night.png', map: 2 },

  { roomID: 315, display: "#janice#'s House", access: true, darkAccess: true, left: 1144, top: 399, width: 135, height: 113, img: 'map/2003.png', night: 'map/2003_night.png', map: 1 },

  { roomID: 325, display: 'Farm', access: true, darkAccess: true, left: 646, top: 419, width: 351, height: 195, img: 'map/325.png', night: 'map/325_night.png', map: 0 },
  { roomID: 350, display: 'Sperm Bank', access: true, darkAccess: false, left: 416, top: 22, width: 291, height: 207, img: 'map/350.png', night: 'map/350_night.png', map: 3 },
  { roomID: 375, display: 'Cop Shop', access: true, darkAccess: true, left: 1064, top: 32, width: 246, height: 202, img: 'map/375.png', night: 'map/375_night.png', map: 2 },
  { roomID: 400, display: 'Mall', access: true, darkAccess: false, left: 530, top: 0, width: 308, height: 212, img: 'map/400.png', night: 'map/400_night.png', map: 2 },
  { roomID: 404, display: "Spankey's", access: true, darkAccess: true, left: 530, top: 375, width: 93, height: 126, img: 'map/404.png', night: 'map/404_night.png', map: 1 },
  { roomID: 405, display: 'Haircut', access: true, darkAccess: false, left: 962, top: 408, width: 88, height: 95, img: 'map/405.png', night: 'map/405_night.png', map: 2 },
  { roomID: 406, display: 'Contacts', access: true, darkAccess: false, left: 962, top: 408, width: 88, height: 95, img: 'map/406.png', night: 'map/406_night.png', map: 2 },
  { roomID: 407, display: 'Makeup', access: true, darkAccess: false, left: 257, top: 209, width: 129, height: 115, img: 'map/407.png', night: 'map/407_night.png', map: 2 },
  { roomID: 408, display: "Stormy's", access: true, darkAccess: true, left: 1056, top: 31, width: 316, height: 282, img: 'map/408.png', night: 'map/408_night.png', map: 1 },
  { roomID: 450, display: 'Park', access: true, darkAccess: true, left: 1378, top: 483, width: 196, height: 211, img: 'map/450.png', night: 'map/450_night.png', map: 0 },
  { roomID: 489, display: 'Cave', access: false, darkAccess: false, left: 1270, top: 446, width: 74, height: 62, img: 'map/489.png', night: 'map/489_night.png', map: 0 },
  { roomID: 500, display: "#zoey#'s", access: true, darkAccess: true, left: 781, top: 51, width: 197, height: 142, img: 'map/500.png', night: 'map/500_night.png', map: 1 },
  { roomID: 525, display: "Zoey's Bar", access: false, darkAccess: true, left: 587, top: 389, width: 152, height: 276, img: 'map/525.png', night: 'map/525_night.png', map: 3 },
  { roomID: 550, display: 'Gym', access: true, darkAccess: false, left: 1072, top: 370, width: 238, height: 179, img: 'map/550.png', night: 'map/550_night.png', map: 2 },
  { roomID: 575, display: 'Sausage', access: true, darkAccess: true, left: 1160, top: 669, width: 155, height: 301, img: 'map/575.png', night: 'map/575_night.png', map: 2 },
  { roomID: 600, display: 'Strip Club', access: false, darkAccess: true, left: 869, top: 394, width: 235, height: 222, img: 'map/600.png', night: 'map/600_night.png', map: 3 },
  { roomID: 625, display: 'Carnival', access: true, darkAccess: true, left: 1605, top: 106, width: 232, height: 173, img: 'map/625.png', night: 'map/625_night.png', map: 3 },
  { roomID: 650, display: "Toy's In Us", access: true, darkAccess: true, left: 1459, top: 712, width: 222, height: 215, img: 'map/650.png', night: 'map/650_night.png', map: 2 },

  { roomID: 700, display: 'Hospital', access: true, darkAccess: true, left: 506, top: 246, width: 392, height: 282, img: 'map/700.png', night: 'map/700_night.png', map: 2 },
  { roomID: 725, display: 'Discotheque', access: false, darkAccess: true, left: 531, top: 688, width: 206, height: 194, img: 'map/725.png', night: 'map/725_night.png', map: 2 },
  { roomID: 750, display: 'Homeless Camp', access: true, darkAccess: true, left: 1663, top: 391, width: 162, height: 208, img: 'map/750.png', night: 'map/750_night.png', map: 2 },
  { roomID: 776, display: 'Church', access: true, darkAccess: true, left: 870, top: 0, width: 242, height: 201, img: 'map/776.png', night: 'map/776_night.png', map: 3 },
  { roomID: 800, display: "#ralph#'s House", access: true, darkAccess: true, left: 1633, top: 414, width: 103, height: 137, img: 'map/800.png', night: 'map/800_night.png', map: 1 },
  { roomID: 825, display: 'Dirty Lot', access: true, darkAccess: true, left: 1697, top: 737, width: 223, height: 233, img: 'map/825.png', night: 'map/825_night.png', map: 2 },
  { roomID: 875, display: 'Football Field', access: true, darkAccess: true, left: 539, top: 683, width: 140, height: 258, img: 'map/875.png', night: 'map/875_night.png', map: 1 },
  { roomID: 900, display: 'University', access: true, darkAccess: true, left: 879, top: 630, width: 225, height: 235, img: 'map/900.png', night: 'map/900_night.png', map: 1 },
  { roomID: 901, display: 'Pool', access: true, darkAccess: false, left: 714, top: 675, width: 142, height: 86, img: 'map/901.png', night: 'map/901_night.png', map: 1 },
  { roomID: 911, display: 'City Hall', access: true, darkAccess: false, left: 1260, top: 646, width: 253, height: 162, img: 'map/910.png', night: 'map/910_night.png', map: 1 },
];

/**
 * Zero-pads a number to two digits.
 * @param {number} n
 * @returns {string}
 */
export function pad2(n) {
  return n < 10 ? `0${n}` : String(n);
}

/**
 * Returns a random integer in [lower, upper).
 * @param {number} lower
 * @param {number} upper
 * @returns {number}
 */
export function rand(lower, upper) {
  return Math.floor(Math.random() * (upper - lower)) + lower;
}

/**
 * Pseudo-normal random number between 0 and 1, centered on 0.5 (Box-Muller transform).
 * @returns {number}
 */
export function randn_bm() {
  for (;;) {
    let u = 0;
    let v = 0;
    while (u === 0) u = Math.random(); // Converting [0,1) to (0,1)
    while (v === 0) v = Math.random();
    const num = (Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v)) / 10.0 + 0.5; // Translate to 0 -> 1
    if (num >= 0 && num <= 1) return num; // otherwise resample
  }
}

/**
 * Constrains a number to the lower and upper bounds of a range.
 * @param {number} number
 * @param {number} lowerBound
 * @param {number} upperBound
 * @returns {number}
 */
export function limitRange(number, lowerBound, upperBound) {
  return Math.min(Math.max(number, lowerBound), upperBound);
}

/**
 * Fisher-Yates shuffle, in place.
 * @template T
 * @param {T[] | null | undefined} array
 * @returns {T[] | null}
 */
export function shuffleArray(array) {
  if (array === null || array === undefined) return null;
  // `i` and `j` are integers computed locally (never user-controlled keys),
  // so the object-injection warning is a false positive here.
  /* eslint-disable security/detect-object-injection */
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const temp = /** @type {T} */ (array[i]);
    array[i] = /** @type {T} */ (array[j]);
    array[j] = temp;
  }
  /* eslint-enable security/detect-object-injection */
  return array;
}

/**
 * Removes the first occurrence of a value, in place.
 * @template T
 * @param {T[]} array
 * @param {T} value
 * @returns {T[]}
 */
export function removeItemByValue(array, value) {
  const index = array.indexOf(value);
  if (index !== -1) array.splice(index, 1);
  return array;
}

/**
 * Escapes the HTML special characters of a text, quotes included.
 * @param {unknown} input
 * @returns {string}
 */
export function cleanText(input) {
  return String(input ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('\u00A0', '&nbsp;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

/**
 * Trims a text and removes one trailing "s".
 * @param {string} text
 * @returns {string}
 */
export function makeSingular(text) {
  const trimmed = text.trim();
  return trimmed.slice(-1).toLowerCase() === 's' ? trimmed.slice(0, -1) : trimmed;
}

/**
 * Shortens a text to `maxLength` characters, ending with "..".
 * @param {string} str
 * @param {number} maxLength
 * @returns {string}
 */
export function trunc(str, maxLength) {
  return str.length > maxLength ? `${str.slice(0, maxLength - 1)}..` : str;
}

/**
 * Wraps a text on word boundaries by inserting `<br />` once a line exceeds `maxLength`.
 * Every word, the last one included, is followed by a space.
 * @param {string} str
 * @param {number} maxLength
 * @returns {string}
 */
export function newLine(str, maxLength) {
  let counter = 0;
  let result = '';
  for (const word of str.split(' ')) {
    if (counter + word.length > maxLength) {
      result += `<br />${word} `;
      counter = word.length + 1;
    } else {
      result += `${word} `;
      counter += word.length + 1;
    }
  }
  return result;
}

/**
 * Replaces the first space met after `limit` characters on a line with `<br/>`.
 * @param {string} str
 * @param {number} limit
 * @returns {string}
 */
export function linebreak(str, limit) {
  let result = '';
  let count = 0;
  for (const char of str) {
    if (count >= limit && char === ' ') {
      count = 0;
      result += '<br/>';
    } else {
      count++;
      result += char;
    }
  }
  return result;
}

/**
 * Chance (in %) to win a duel from my score and theirs. `undefined` when the difference is not an integer.
 * @param {number} mine
 * @param {number} theirs
 * @returns {number | undefined}
 */
export function getDiceRollPercentage(mine, theirs) {
  const diff = mine - theirs;
  if (diff < DICE_TABLE_MIN) return 100;
  if (diff > DICE_TABLE_MAX) return 0;
  return DICE_ROLL_TABLE[diff - DICE_TABLE_MIN];
}

/**
 * Chance (in %) to reach a single roll: the duel table shifted by 18.
 * @param {number} num
 * @returns {number | undefined}
 */
export function getSingleRoll(num) {
  return getDiceRollPercentage(num - SINGLE_ROLL_OFFSET, 0);
}

/**
 * Letter grade of a percentage.
 * @param {number} percentage
 * @returns {string}
 */
export function getGrade(percentage) {
  const grade = GRADES.find(([minimumExclusive]) => percentage > minimumExclusive);
  return grade ? grade[1] : 'F';
}

/** Adds `Number.prototype.between` and `String.prototype.capitalize`, still used by the legacy scripts. */
function installPrototypeExtensions() {
  Object.defineProperty(Number.prototype, 'between', {
    // Exclusive on the lower bound, inclusive on the upper one; the bounds can be given in any order.
    /**
     * @this {number}
     * @param {number} a
     * @param {number} b
     */
    value: function between(a, b) {
      return this > Math.min(a, b) && this <= Math.max(a, b);
    },
    writable: true,
    configurable: true,
  });
  Object.defineProperty(String.prototype, 'capitalize', {
    value: function capitalize() {
      return this.charAt(0).toUpperCase() + this.slice(1);
    },
    writable: true,
    configurable: true,
  });
}

installPrototypeExtensions();
import $ from 'jquery';

export const g = {
  ratio: 1,
  roomTimeout: /** @type {any} */ (null),
  roomTimeout2: /** @type {any} */ (null),
  pass: /** @type {any} */ (null),
  internal: /** @type {any} */ (null),
  fight: /** @type {any} */ (null),
  map: /** @type {any} */ (null),
  roomAdd: /** @type {unknown[]} */ ([]),
  saveState: /** @type {any} */ (null),
  startDate: START_DATE,
  version: 28.2,
  versionText: '0.1.0 - DEC 2026',
  newLoad: true,
  back: false,
  altview: false,
  tview: 'f',
  cockDisplay: 'c',
  prevRoom: undefined,
  prevview: /** @type {any} */ (null),
  passtime: [0, 10, 11, 15, 16, 29, 50, 51, 52, 55, 100, 184, 185, 225, 408, 450, 475, 478, 479, 480, 482, 484, 500, 503, 585, 586, 650, 750, 901, 902],
  roomChange: [10, 12, 56, 184, 185, 201, 209, 318, 320, 451, 452, 482, 484, 503, 527, 552, 553, 602, 727, 875, 902, 903],
  popArray: /** @type {string[]} */ ([]),
  roomID: 1,
  // A copy: the clock moves, the start date must not.
  dt: new Date(START_DATE),
  walk: /** @type {any} */ (null),
  statpage: 0,
  roomMap: /** @type {RoomMapEntry[]} */ ([]),
  st: /** @type {unknown[]} */ ([]),
  fmap: undefined,
  nextRoomId: 0,
  pastSaves: /** @type {unknown[]} */ ([]),
  skipNextRoomSave: false,
  skipChat: false,
  saveAlert: false,
  noticeQueues: /** @type {Record<string, { id: number, notice: string }[]>} */ ({}),
  noticeCounter: 0,
  // Horizontal shift of the game for the "right" alignment, set by applyAlignment().
  offsetX: 0,
  rooms: ROOMS,

  // Pure helpers, re-exposed on `g` for the legacy scripts.
  rand,
  randn_bm,
  limitRange,
  shuffleArray,
  removeItemByValue,
  cleanText,
  makeSingular,
  trunc,
  newLine,
  linebreak,
  getDiceRollPercentage,
  getSingleRoll,
  getGrade,

  /**
   * Compares two game variables.
   * @param {string} first
   * @param {string} second
   */
  gt(first, second) {
    return gv.get(first) > gv.get(second);
  },

  /**
   * Shows the pop-up that matches a game variable change.
   * @param {string} name
   * @param {number} amount
   */
  checkPop(name, amount) {
    switch (name) {
      case 'money':
        if (amount < 0) {
          g.popUpNotice(`You spent<br />$${Math.abs(amount)}`);
        } else if (amount > 0) {
          g.popUpNotice(`You received<br />$${amount}`);
        }
        break;
      case 'jobConstructionPay':
        if (amount < 40) {
          g.popUpNotice(`You got a<br />$${amount} raise`);
        }
        break;
      case 'hormone':
        if (amount > 0) {
          g.popUpNotice('You feel more feminine');
        }
        sstat.makeGraph();
        break;
      case 'cheerleader':
        sstat.makeGraph();
        break;
      case 'energy':
        if (amount > 0) {
          g.popUpNotice(`You gained ${amount} energy`);
        } else if (amount < 0) {
          g.popUpNoticeBottom(`You lost ${Math.abs(amount)} energy`);
        }
        cl.energydisplay();
        break;
      case 'arousal': // 0-100
        cl.cockDisplay();
        break;
      case 'fitness':
        g.popUpNotice(`Your fitness ${amount < 0 ? 'decreased' : 'increased'} by ${Math.abs(amount)}`);
        sstat.makeGraph();
        break;
      case 'fitnessLevel':
        g.popUpNotice('Your fitness level has INCREASED!!');
        sstat.makeGraph();
        break;
      case 'leg':
        g.popUpNotice(`Your legs are ${amount < 0 ? 'weaker' : 'stronger'}`);
        sstat.makeGraph();
        break;
      case 'body':
        g.popUpNotice(`Your arms are ${amount < 0 ? 'weaker' : 'stronger'}`);
        sstat.makeGraph();
        break;
      case 'fame':
        g.popUpNotice(amount > 20 ? 'You became a lot more famous in this town. ' : 'You gained a little notoriety');
        break;
    }
  },

  /** @param {NoticeConfig} config */
  renderNoticeQueue(config) {
    const element = $(config.selector);
    const queue = g.noticeQueues[config.selector] ?? [];

    if (queue.length === 0) {
      element.stop(true, true).fadeOut(config.fadeOut);
      return;
    }

    const html = queue.map((entry) => entry.notice).join('<hr />');

    if (element.is(':visible')) {
      element.stop(true, true).html(html).show();
    } else {
      element.stop(true, true).html(html).fadeIn(config.fadeIn);
    }
  },

  /** @param {NoticeConfig} config */
  showNotice(config) {
    if (!Object.hasOwn(g.noticeQueues, config.selector)) {
      g.noticeQueues[config.selector] = [];
    }

    const queue = /** @type {{ id: number, notice: string }[]} */ (g.noticeQueues[config.selector]);
    const noticeId = ++g.noticeCounter;
    queue.push({ id: noticeId, notice: config.notice });
    if (queue.length > MAX_QUEUED_NOTICES) {
      queue.shift();
    }

    g.renderNoticeQueue(config);

    setTimeout(() => {
      const currentQueue = g.noticeQueues[config.selector] ?? [];
      const index = currentQueue.findIndex((entry) => entry.id === noticeId);
      if (index !== -1) {
        currentQueue.splice(index, 1);
      }
      g.renderNoticeQueue(config);
    }, config.delay > 0 ? config.delay : config.fadeOut);

    g.popupNoticeHistory(config.notice);
  },

  /** @param {string} notice */
  popUpNotice(notice) {
    g.showNotice({ selector: '#char_alert', notice, fadeIn: 200, fadeOut: 2200, delay: 0 });
  },

  /** @param {string} notice */
  popUpNoticeBottom(notice) {
    const selector = $('.room-btn[data-room="1003"]:visible, .room-img[data-room="1003"]:visible').length > 0
      ? '#char_alert'
      : '#char_alert_bottom';

    g.showNotice({ selector, notice, fadeIn: 200, fadeOut: 700, delay: 1200 });
  },

  /** @param {string} notice */
  popupNoticeHistory(notice) {
    g.popArray.unshift(notice);
    if (g.popArray.length > MAX_NOTICE_HISTORY) {
      g.popArray.pop();
    }

    if ($('#room_left_walk_sub').is(':visible')) {
      char.makeWalk();
    }
  },

  /** Current hour of the game clock, with the minutes as a decimal. */
  gethourdecimal() {
    return g.dt.getHours() + (g.dt.getMinutes() / 60);
  },

  /**
   * Finds a room by id; the room stored at index 8 when it is unknown.
   * @param {number} roomID
   * @returns {Room}
   */
  fr(roomID) {
    return g.getRooms(roomID) ?? /** @type {Room} */ (g.rooms.at(FALLBACK_ROOM_INDEX));
  },

  /**
   * Finds a room by id.
   * @param {number} roomID
   * @returns {Room | null}
   */
  getRooms(roomID) {
    return g.rooms.find((room) => room.roomID === roomID) ?? null;
  },

  /** Rebuilds the map from the template: every entry is a fresh object. */
  roomMapInit() {
    g.roomMap = ROOM_MAP_TEMPLATE.map((entry) => ({ ...entry }));
  },

  /**
   * @param {number} roomID
   * @param {boolean} access
   * @param {boolean} darkAccess
   */
  roomMapAccess(roomID, access, darkAccess) {
    for (const entry of g.roomMap) {
      if (entry.roomID === roomID) {
        entry.access = access;
        entry.darkAccess = darkAccess;
      }
    }
  },

  roomMapAccessAll() {
    for (const entry of g.roomMap) {
      entry.access = true;
      entry.darkAccess = true;
    }
  },

  /**
   * @param {number} roomID
   * @returns {{ access: boolean, darkAccess: boolean }}
   */
  hasAccess(roomID) {
    const result = { access: false, darkAccess: false };
    for (const entry of g.roomMap) {
      if (entry.roomID === roomID) {
        result.access = entry.access;
        result.darkAccess = entry.darkAccess;
      }
    }
    return result;
  },

  /**
   * @param {number} roomId
   * @returns {RoomMapEntry | null}
   */
  getRoomMap(roomId) {
    return g.roomMap.find((entry) => entry.roomID === roomId) ?? null;
  },

  /** Scales the game to the window and the character panel with it. */
  setRatio() {
    const width = $(window).width() ?? DESIGN_WIDTH;
    const height = $(window).height() ?? DESIGN_HEIGHT;
    g.ratio = width / height > DESIGN_WIDTH / DESIGN_HEIGHT ? height / DESIGN_HEIGHT : width / DESIGN_WIDTH;
    const size = { width: 300 * g.ratio, height: 620 * g.ratio };
    $('.char-container').css(size);
    $('#char-bg').css(size);
    g.applyAlignment();
  },

  // Settings > Alignment: on windows wider than 16:9, "right" moves the game right by the width of the
  // left menu (300 game px) so the menu sits beside it instead of over it - or by less if there isn't
  // that much spare room. The left menu stays on the left. "left" is the original layout.
  applyAlignment() {
    const align = (typeof gv !== 'undefined' && gv.i('gameAlign') > -1) ? gv.get('gameAlign') : 'left';
    const spare = Math.max(0, Math.floor(($(window).width() ?? DESIGN_WIDTH) - DESIGN_WIDTH * g.ratio));
    g.offsetX = align === 'right' ? Math.min(spare, Math.floor(LEFT_MENU_WIDTH * g.ratio)) : 0;
    $('.room-full').css({
      transform: g.offsetX > 0 ? `translateX(${g.offsetX}px)` : '',
      width: g.offsetX > 0 ? `${Math.ceil(DESIGN_WIDTH * g.ratio)}px` : '',
    });
    $('.room-left').css('left', g.offsetX > 0 ? `${-g.offsetX}px` : '');
  },

  /**
   * @param {string} id
   * @param {string} details
   */
  error(id, details) {
    console.log(`id: ${id} -- ${details}`);
  },

  /**
   * English weekday name of a date.
   * @param {Date} dt
   */
  dow(dt) {
    return WEEKDAYS[dt.getDay()];
  },

  /**
   * True when the game hour is between both bounds, inclusive.
   * @param {number} startTime
   * @param {number} endTime
   */
  hourBetween(startTime, endTime) {
    const hours = g.dt.getHours();
    return hours >= startTime && hours <= endTime;
  },

  /**
   * Number of calendar days between two dates, whatever their order.
   * @param {Date} startDate
   * @param {Date} endDate
   */
  diffDatesByDays(startDate, endDate) {
    const start = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());
    const end = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate());
    return Math.ceil(Math.abs(end.getTime() - start.getTime()) / MS_PER_DAY);
  },

  /**
   * Whole minutes from `endDate` to `startDate` (negative when `startDate` is earlier).
   * @param {Date} startDate
   * @param {Date} endDate
   */
  diffDateByMinutes(startDate, endDate) {
    return Math.floor((startDate.getTime() - endDate.getTime()) / MS_PER_MINUTE);
  },

  /**
   * Name of the function that draws a room.
   * @param {number} roomID
   */
  room(roomID) {
    return `room${roomID}`;
  },

  isNight() {
    return !g.hourBetween(6, 19);
  },

  /**
   * @param {number} height
   * @param {number} width
   * @param {number} top
   * @param {number} left
   */
  makeCss(height, width, top, left) {
    return ` height:${height * g.ratio}px; width:${width * g.ratio}px; top:${top * g.ratio}px; left:${left * g.ratio}px; `;
  },

  /** @param {'s' | 'l' | 'super' | undefined} [size] */
  cssText(size) {
    const baseFontSize = FONT_SIZES.get(size ?? '') ?? DEFAULT_FONT_SIZE;
    return ` font-size: ${baseFontSize * g.ratio}px; `;
  },

  save() {
    return {
      roomMap: g.roomMap
        .filter((entry) => entry.access || entry.darkAccess)
        .map(({ roomID, access, darkAccess }) => ({ roomID, access, darkAccess })),
      roomID: g.roomID,
      dt: g.dt, // g.dtstring() // timezone share bug fix
      map: $.extend(true, {}, g.map),
      popArray: g.popArray.slice(),
    };
  },

  /**
   * Restores a state made by `save()`. The date can be a Date, an ISO string or a `dtstring()` text.
   * @param {{ roomID: number, dt: Date | string | number, map?: object, popArray?: string[], roomMap: { roomID: number, access: boolean, darkAccess: boolean }[] }} rma
   */
  load(rma) {
    g.initGame();
    g.roomID = rma.roomID;
    if (typeof rma.dt === 'string' && rma.dt.includes('|')) {
      // `dtstring()` writes a 1-based month, a Date wants a 0-based one.
      const [year = 0, month = 1, day = 1, hours = 0, minutes = 0, seconds = 0] = rma.dt.split('|').map(Number);
      g.dt = new Date(year, month - 1, day, hours, minutes, seconds, 0);
    } else {
      g.dt = new Date(rma.dt);
    }
    g.prevview = null;

    if (rma.map !== undefined) {
      g.map = $.extend(true, {}, rma.map);
    }
    g.popArray = rma.popArray === undefined ? [] : rma.popArray.slice();

    g.roomMapInit();

    for (const saved of rma.roomMap) {
      const target = g.getRoomMap(saved.roomID);
      if (target) {
        // Only ever switches a flag ON: a room unlocked by the new game stays unlocked.
        if (saved.access) target.access = true;
        if (saved.darkAccess) target.darkAccess = true;
      }
    }
  },

  initGame() {
    g.roomID = START_ROOM_ID;
    g.dt = char.addMinutes(g.startDate, START_MINUTES);
    gv.init();
    g.roomMapInit();
  },

  /** The game clock as `YYYY|MM|DD|hh|mm|ss` (1-based month). */
  dtstring() {
    const { dt } = g;
    return [dt.getFullYear(), pad2(dt.getMonth() + 1), pad2(dt.getDate()), pad2(dt.getHours()), pad2(dt.getMinutes()), pad2(dt.getSeconds())].join('|');
  },

  /** Passes the night: optionally skips days, remembers the room, then goes to the sleep scene. */
  sleep(days = 0) {
    if (days !== 0) {
      char.addDays(days);
    }
    g.pass = g.roomID;
    char.room(28);
  },
};

// Bridge for the legacy scripts, which read the bare global `g`. Remove it once none of them does.
Object.assign(globalThis, { g });
