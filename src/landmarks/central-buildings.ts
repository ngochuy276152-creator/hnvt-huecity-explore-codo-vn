import * as THREE from 'three';
import { LAND_Y } from '../config.ts';
import { Buf, KIND, KIND_FLOOD, hex, shade, unflat, ringCentre, signedArea, obb } from '../geo/buf.ts';
import { lightMaterial } from '../geo/materials.ts';
import { groundHeightAt } from './helpers.ts';
import { placeOwns } from './places/index.ts';
import {
  type RingMetrics,
  type LightCollector,
  createLightCollector,
  ringMetrics,
  offsetRing,
  shrinkRing,
  localPt,
  localBox,
  boxInsideRing,
  drawBasePlinth,
  drawEdgeColonadeDetails,
  drawCentralGlassTower,
  drawCourtyardPitchedRoof,
} from './central-helpers.ts';

type BuilderKind =
  | 'morin'
  | 'imperial'
  | 'indochine_palace'
  | 'la_residence'
  | 'silk_path'
  | 'truong_tien_plaza'
  | 'post_office'
  | 'learning_center'
  | 'city_hall'
  | 'cultural_hall'
  | 'muong_thanh'
  | 'century_riverside'
  | 'huong_giang'
  | 'senna'
  | 'midtown'
  | 'alba'
  | 'hospital_modern'
  | 'hospital_colonial'
  | 'song_platform'
  | 'thanh_uy'
  | 'city_library'
  | 'univ_intl'
  | 'huecit'
  | 'youth_center'
  | 'univ_modern'
  | 'pastoral_center'
  | 'francis_xavier'
  | 'lieu_quan'
  | 'caodai_temple'
  | 'arena_dome'
  | 'thuanhoa_civic'
  | 'petrol_station'
  | 'book_pavilion'
  | 'brand_cafe'
  | 'acb_bank'
  | 'pagoda_hall'
  | 'heritage_mansion'
  | 'hue_shophouse'
  | 'school_colonial'
  | 'school_shed'
  | 'modern_campus'
  | 'stadium_stand'
  | 'avd_civic'
  | 'music_academy'
  | 'tu_hieu_hall'
  | 'glass_tower';

interface CentralSpec {
  id: string;
  cx: number;
  cz: number;
  kind: BuilderKind;
  h?: number;
  variant?: number;
}

const CENTRAL_SPECS: CentralSpec[] = [
  { id: 'saigon_morin', cx: 152.7, cz: 248.2, kind: 'morin' },
  { id: 'imperial_hotel', cx: 212.6, cz: 390.7, kind: 'imperial' },
  { id: 'indochine_palace', cx: 984.1, cz: 839.0, kind: 'indochine_palace' },
  { id: 'la_residence', cx: -929.3, cz: 1083.2, kind: 'la_residence' },
  { id: 'silk_path', cx: -918.8, cz: 1246.5, kind: 'silk_path' },
  { id: 'truong_tien_plaza', cx: -113.2, cz: -212.7, kind: 'truong_tien_plaza' },
  { id: 'buu_dien_hue', cx: 154.1, cz: 447.1, kind: 'post_office' },
  { id: 'hoc_lieu_hue', cx: -115.3, cz: 500.4, kind: 'learning_center' },
  { id: 'ubnd_tp_hue', cx: -386.4, cz: 769.5, kind: 'city_hall' },
  { id: 'nha_van_hoa_hue', cx: -364.4, cz: -35.5, kind: 'cultural_hall' },
  { id: 'muong_thanh_hue', cx: 496.5, cz: -60.3, kind: 'muong_thanh' },
  { id: 'century_riverside', cx: 509.8, cz: -204.8, kind: 'century_riverside' },
  { id: 'huong_giang_hotel', cx: 598.2, cz: -236.8, kind: 'huong_giang' },
  { id: 'senna_hue', cx: 504.1, cz: 335.1, kind: 'senna' },
  { id: 'midtown_hue', cx: 587.6, cz: 49.1, kind: 'midtown' },
  { id: 'alba_hotel', cx: 684.5, cz: 416.8, kind: 'alba' },

  // Bệnh viện Trung ương Huế complex
  { id: 'bvtw_hightech_1', cx: -126.3, cz: 658.1, kind: 'hospital_modern', h: 32, variant: 1 },
  { id: 'bvtw_hightech_2', cx: -75.3, cz: 716.5, kind: 'hospital_modern', h: 32, variant: 2 },
  { id: 'bvtw_intl', cx: -199.3, cz: 827.0, kind: 'hospital_modern', h: 26.5, variant: 3 },
  { id: 'bvtw_block_4', cx: -263.8, cz: 914.6, kind: 'hospital_modern', h: 26.5, variant: 0 },
  { id: 'bvtw_block_5', cx: -112.0, cz: 774.4, kind: 'hospital_modern', h: 27, variant: 0 },
  { id: 'bvtw_block_6', cx: -133.9, cz: 845.8, kind: 'hospital_modern', h: 21.5, variant: 0 },
  { id: 'bvtw_block_7', cx: -244.2, cz: 783.5, kind: 'hospital_modern', h: 21.5, variant: 0 },
  { id: 'bvtw_ward_east', cx: -243.4, cz: 653.1, kind: 'hospital_colonial', h: 16.5 },
  { id: 'bvtw_ward_historic', cx: -258.7, cz: 697.3, kind: 'hospital_colonial', h: 10 },

  // Commercial / Civic / Cultural / Academic anchors (Google Maps Phase 1 & 2)
  { id: 'song_platform', cx: 1143.4, cz: 823.5, kind: 'song_platform' },
  { id: 'thanh_uy_hue', cx: 707.3, cz: 763.0, kind: 'thanh_uy' },
  { id: 'thu_vien_hue', cx: 855.8, cz: 530.6, kind: 'city_library' },
  { id: 'khoa_quoc_te_dhh', cx: -816.6, cz: 1134.1, kind: 'univ_intl' },
  { id: 'huecit', cx: -769.1, cz: 1104.3, kind: 'huecit' },
  { id: 'tt_thanh_thieu_nhi', cx: -706.8, cz: 1066.5, kind: 'youth_center' },
  { id: 'dh_su_pham_1', cx: -153.1, cz: 1095.1, kind: 'univ_modern', h: 17 },
  { id: 'dh_su_pham_2', cx: -160.5, cz: 1177.7, kind: 'univ_modern', h: 27.5 },
  { id: 'tt_muc_vu', cx: -323.2, cz: 1358.9, kind: 'pastoral_center' },
  { id: 'phanxico_xavier', cx: 348.0, cz: 546.7, kind: 'francis_xavier' },
  { id: 'lieu_quan', cx: -121.6, cz: 399.9, kind: 'lieu_quan' },

  // Newly added Google-Maps-referenced central Huế landmarks
  { id: 'khong_gian_sach_hue', cx: 3.0, cz: 283.9, kind: 'book_pavilion' },
  { id: 'phuc_long_hue', cx: -147.2, cz: 602.5, kind: 'brand_cafe' },
  { id: 'bao_ton_di_tich_hue', cx: -566.9, cz: -350.2, kind: 'heritage_mansion', h: 13.5, variant: 0 },
  { id: 'thanh_that_cao_dai', cx: 944.9, cz: 797.8, kind: 'caodai_temple' },
  { id: 'nha_thi_dau_trung_tam', cx: 1486.7, cz: 371.8, kind: 'arena_dome' },
  { id: 'ubnd_thuan_hoa', cx: 1453.0, cz: 623.6, kind: 'thuanhoa_civic', h: 32.5, variant: 0 },
  { id: 'hcc_thuan_hoa', cx: 1456.9, cz: 665.1, kind: 'thuanhoa_civic', h: 16.5, variant: 1 },
  { id: 'so_cong_thuong', cx: 906.6, cz: 548.5, kind: 'modern_campus', h: 17.5, variant: 0 },
  { id: 'tue_tinh_duong_lien_hoa', cx: 895.8, cz: 462.6, kind: 'heritage_mansion', h: 13.5, variant: 1 },
  { id: 'chua_phu_hoi', cx: 812.8, cz: -277.3, kind: 'pagoda_hall' },
  { id: 'tinh_tam_vegan', cx: 764.3, cz: -350.1, kind: 'hue_shophouse', h: 11.5, variant: 0 },
  { id: 'hue_tours_corner', cx: 647.0, cz: -79.5, kind: 'hue_shophouse', h: 11.0, variant: 1 },
  { id: 'acb_bank_hue', cx: -552.7, cz: 151.1, kind: 'acb_bank' },
  { id: 'petrolimex_so_1', cx: 1063.8, cz: 1056.7, kind: 'petrol_station' },
  { id: 'thcs_nguyen_chi_dieu', cx: 335.9, cz: 875.9, kind: 'school_colonial', h: 16.0, variant: 2 },
  { id: 'phu_tung_thien_vuong', cx: 139.8, cz: 1352.7, kind: 'heritage_mansion', h: 6.2, variant: 2 },
  { id: 'dai_hoc_hue_hq', cx: -1003.1, cz: 1117.9, kind: 'school_colonial', h: 11.4, variant: 3 },
  { id: 'dai_hoc_hue_courtyard', cx: -998.6, cz: 1164.0, kind: 'modern_campus', h: 6.2, variant: 3 },
  { id: 'mieu_long_thuyen', cx: -949.3, cz: 420.2, kind: 'heritage_mansion', h: 4.5, variant: 3 },

  // Trường THPT Hai Bà Trưng heritage rose-cream campus
  { id: 'hbt_hieu_bo', cx: -466.3, cz: 817.7, kind: 'school_colonial', h: 11.5, variant: 0 },
  { id: 'hbt_truyen_thong', cx: -531.9, cz: 862.2, kind: 'school_colonial', h: 10.5, variant: 1 },
  { id: 'hbt_phong_hoc_1', cx: -471.3, cz: 935.6, kind: 'school_colonial', h: 13.0, variant: 1 },
  { id: 'hbt_phong_hoc_2', cx: -411.4, cz: 882.5, kind: 'school_colonial', h: 13.0, variant: 1 },
  { id: 'hbt_thuc_hanh', cx: -352.7, cz: 948.5, kind: 'school_colonial', h: 16.0, variant: 1 },
  { id: 'hbt_nha_thi_dau', cx: -404.0, cz: 1002.1, kind: 'modern_campus', h: 12.0, variant: 1 },
  { id: 'hbt_nha_choi', cx: -401.1, cz: 954.0, kind: 'school_colonial', h: 11.5, variant: 1 },
  { id: 'hbt_hoi_truong', cx: -379.2, cz: 978.6, kind: 'school_colonial', h: 9.0, variant: 1 },
  { id: 'hbt_canteen', cx: -355.8, cz: 928.2, kind: 'hue_shophouse', h: 5.0, variant: 2 },
  { id: 'hbt_nha_xe_1', cx: -424.5, cz: 846.7, kind: 'school_shed' },
  { id: 'hbt_nha_xe_2', cx: -506.0, cz: 919.4, kind: 'school_shed' },

  // Trường THPT Nguyễn Trường Tộ & Đại học Y Dược Huế campus blocks
  { id: 'thpt_nguyen_truong_to', cx: 338.4, cz: 389.3, kind: 'school_colonial', h: 26.0, variant: 2 },
  { id: 'dhyd_block_1', cx: -218.8, cz: 1095.5, kind: 'modern_campus', h: 28.0, variant: 2 },
  { id: 'dhyd_block_2', cx: -53.1, cz: 1044.9, kind: 'modern_campus', h: 19.0, variant: 2 },
  { id: 'dhyd_block_3', cx: -235.7, cz: 1126.1, kind: 'modern_campus', h: 19.0, variant: 0 },
  { id: 'dhyd_block_4', cx: -86.7, cz: 1119.2, kind: 'modern_campus', h: 20.5, variant: 2 },
  { id: 'dhyd_block_5', cx: -122.0, cz: 1105.2, kind: 'modern_campus', h: 19.5, variant: 3 },

  // High-rise central commercial / bank / hotel / office towers (Hùng Vương - Lê Lợi - Lý Thường Kiệt - Bà Triệu - Tố Hữu)
  { id: 'tower_hv_65', cx: 298.0, cz: 341.9, kind: 'glass_tower', h: 65, variant: 0 },
  { id: 'tower_dongda_58', cx: 300.9, cz: 545.8, kind: 'glass_tower', h: 58, variant: 1 },
  { id: 'tower_ngasau_52a', cx: 600.6, cz: 463.3, kind: 'glass_tower', h: 52, variant: 2 },
  { id: 'tower_ngasau_52b', cx: 604.2, cz: 482.4, kind: 'glass_tower', h: 52, variant: 3 },
  { id: 'tower_leloi_51', cx: 568.9, cz: -37.2, kind: 'glass_tower', h: 51, variant: 0 },
  { id: 'tower_leloi_49', cx: 565.1, cz: -42.8, kind: 'glass_tower', h: 49.2, variant: 2 },
  { id: 'tower_hht_49', cx: 243.5, cz: 276.8, kind: 'glass_tower', h: 49, variant: 1 },
  { id: 'tower_tcv_49', cx: 433.1, cz: 286.3, kind: 'glass_tower', h: 49, variant: 3 },
  { id: 'tower_hv_48', cx: 279.5, cz: 350.4, kind: 'glass_tower', h: 48.9, variant: 2 },
  { id: 'tower_hp_48', cx: 287.8, cz: 795.0, kind: 'glass_tower', h: 48, variant: 0 },
  { id: 'tower_bt_46', cx: 659.4, cz: 556.2, kind: 'glass_tower', h: 46.5, variant: 1 },
  { id: 'tower_ntp_45', cx: 652.4, cz: 376.9, kind: 'glass_tower', h: 45, variant: 3 },
  { id: 'tower_bt_44a', cx: 725.8, cz: 517.8, kind: 'glass_tower', h: 44.5, variant: 2 },
  { id: 'tower_cva_44', cx: 642.7, cz: -31.3, kind: 'glass_tower', h: 44.5, variant: 0 },
  { id: 'tower_bt_43', cx: 700.5, cz: 538.8, kind: 'glass_tower', h: 43.5, variant: 1 },
  { id: 'tower_hv_43a', cx: 915.4, cz: 921.1, kind: 'glass_tower', h: 43, variant: 3 },
  { id: 'tower_hv_43b', cx: 897.9, cz: 937.3, kind: 'glass_tower', h: 43, variant: 0 },
  { id: 'tower_ancuu_39', cx: 308.8, cz: 1320.7, kind: 'glass_tower', h: 39, variant: 2 },
  { id: 'tower_vts_37', cx: 706.2, cz: 56.5, kind: 'glass_tower', h: 37.5, variant: 1 },
  { id: 'tower_nh_37', cx: 71.0, cz: 869.6, kind: 'glass_tower', h: 37.5, variant: 3 },
  { id: 'tower_leloi_36', cx: 517.0, cz: -89.5, kind: 'glass_tower', h: 36.5, variant: 4 },
  { id: 'tower_dc_36', cx: 572.8, cz: 166.3, kind: 'glass_tower', h: 36, variant: 0 },
  { id: 'tower_bennghe_35', cx: 1052.4, cz: -59.0, kind: 'glass_tower', h: 35.5, variant: 2 },
  { id: 'tower_tcv_34', cx: 404.6, cz: 211.5, kind: 'glass_tower', h: 34, variant: 1 },
  { id: 'tower_ph_33', cx: 615.6, cz: -141.8, kind: 'glass_tower', h: 33.5, variant: 3 },
  { id: 'tower_hvh_33', cx: 485.6, cz: 473.7, kind: 'glass_tower', h: 33.5, variant: 0 },
  { id: 'tower_hvh_32', cx: 490.8, cz: 484.2, kind: 'glass_tower', h: 32.5, variant: 2 },
  { id: 'tower_ltk_29', cx: 263.3, cz: 616.9, kind: 'glass_tower', h: 29.5, variant: 5 },
  { id: 'tower_hv_29', cx: 308.0, cz: 321.7, kind: 'glass_tower', h: 29.5, variant: 6 },
  { id: 'tower_dapda_29', cx: 723.0, cz: -362.6, kind: 'glass_tower', h: 29.0, variant: 7 },
  { id: 'tower_nq_27', cx: -16.1, cz: 974.9, kind: 'glass_tower', h: 27.0, variant: 4 },
  { id: 'tower_tothu_27', cx: 795.6, cz: 850.7, kind: 'glass_tower', h: 27.0, variant: 5 },
  { id: 'tower_hbt_25', cx: 109.2, cz: 392.6, kind: 'glass_tower', h: 25.0, variant: 6 },
  { id: 'tower_lhp_25', cx: 13.9, cz: 709.7, kind: 'glass_tower', h: 25.0, variant: 7 },
  { id: 'tower_nq_24', cx: -51.0, cz: 753.9, kind: 'glass_tower', h: 24.5, variant: 4 },
  { id: 'tower_dd_24', cx: 282.3, cz: 689.0, kind: 'glass_tower', h: 24.0, variant: 5 },
  { id: 'tower_nq_22', cx: 664.3, cz: 710.9, kind: 'glass_tower', h: 22.5, variant: 6 },
  { id: 'tower_senna_21', cx: 500.6, cz: 279.6, kind: 'glass_tower', h: 21.5, variant: 7 },
  { id: 'tower_kdg_21', cx: 342.7, cz: 1040.5, kind: 'glass_tower', h: 21.5, variant: 4 },
  { id: 'tower_thuanhoa_21', cx: 937.4, cz: 976.9, kind: 'glass_tower', h: 21.6, variant: 5 },
  { id: 'tower_bt_20', cx: 777.8, cz: 621.3, kind: 'glass_tower', h: 20.0, variant: 6 },
  { id: 'tower_ltk_20', cx: 427.0, cz: 1002.4, kind: 'glass_tower', h: 20.5, variant: 7 },
  { id: 'tower_dd_20', cx: 305.9, cz: 907.4, kind: 'glass_tower', h: 20.5, variant: 4 },
  { id: 'tower_ntp_20', cx: 760.0, cz: 153.8, kind: 'glass_tower', h: 20.5, variant: 5 },
  { id: 'tower_tcv_20', cx: 457.9, cz: 314.6, kind: 'glass_tower', h: 20.5, variant: 6 },
  { id: 'tower_vts_19', cx: 651.9, cz: 144.8, kind: 'glass_tower', h: 19.5, variant: 7 },
  { id: 'tower_hp_19', cx: 547.4, cz: 1093.3, kind: 'glass_tower', h: 19.5, variant: 4 },
  { id: 'tower_bt_18', cx: 784.1, cz: 451.1, kind: 'glass_tower', h: 18.5, variant: 5 },
  { id: 'tower_lnn_18', cx: 470.6, cz: 67.2, kind: 'glass_tower', h: 18.0, variant: 6 },
  { id: 'tower_th_18', cx: 919.8, cz: 1071.1, kind: 'glass_tower', h: 18.0, variant: 7 },

  // Sân vận động Tự Do (Khán đài A, B, Đông, Tây)
  { id: 'svd_b', cx: 918.3, cz: 247.6, kind: 'stadium_stand', h: 18.0, variant: 0 },
  { id: 'svd_a', cx: 941.7, cz: 110.3, kind: 'stadium_stand', h: 10.0, variant: 1 },
  { id: 'svd_w', cx: 843.6, cz: 163.1, kind: 'stadium_stand', h: 5.5, variant: 2 },
  { id: 'svd_e', cx: 1022.0, cz: 193.4, kind: 'stadium_stand', h: 4.4, variant: 2 },

  // Khu Hành chính công TP. Huế — An Vân Dương (Võ Nguyên Giáp - Tố Hữu)
  { id: 'avd_tthcc_main', cx: 1988.7, cz: 459.7, kind: 'avd_civic', h: 28.0, variant: 0 },
  { id: 'avd_civic_1', cx: 1991.0, cz: 617.5, kind: 'avd_civic', h: 24.0, variant: 1 },
  { id: 'avd_civic_2', cx: 1927.3, cz: 675.3, kind: 'avd_civic', h: 20.0, variant: 2 },
  { id: 'avd_civic_3', cx: 2030.3, cz: 660.6, kind: 'avd_civic', h: 14.0, variant: 2 },
  { id: 'avd_civic_4', cx: 1959.9, cz: 753.3, kind: 'avd_civic', h: 18.0, variant: 2 },

  // Học viện Âm nhạc Huế (01 Lê Lợi)
  { id: 'music_rotunda', cx: -1095.2, cz: 1068.5, kind: 'music_academy', h: 15.0, variant: 0 },
  { id: 'music_main', cx: -1060.0, cz: 1104.0, kind: 'music_academy', h: 19.0, variant: 1 },
  { id: 'music_west', cx: -1234.2, cz: 1087.1, kind: 'music_academy', h: 18.0, variant: 1 },
  { id: 'music_south', cx: -1159.2, cz: 1175.0, kind: 'music_academy', h: 16.5, variant: 1 },

  // Trường ĐH Sư phạm Huế (34 Lê Lợi) heritage & classroom blocks
  { id: 'dhsp_colonial_1', cx: -285.9, cz: 1092.7, kind: 'school_colonial', h: 13.0, variant: 2 },
  { id: 'dhsp_colonial_2', cx: -262.2, cz: 1178.8, kind: 'school_colonial', h: 15.0, variant: 2 },
  { id: 'dhsp_hall_north', cx: -193.8, cz: 968.5, kind: 'modern_campus', h: 17.0, variant: 2 },

  // Chùa Từ Hiếu monastic halls (Lê Ngô Cát)
  { id: 'tuhieu_1', cx: -2480.7, cz: 3566.5, kind: 'tu_hieu_hall', h: 7.5 },
  { id: 'tuhieu_2', cx: -2498.6, cz: 3552.5, kind: 'tu_hieu_hall', h: 7.0 },
  { id: 'tuhieu_3', cx: -2520.1, cz: 3554.1, kind: 'tu_hieu_hall', h: 7.0 },
  { id: 'tuhieu_4', cx: -2546.9, cz: 3467.3, kind: 'tu_hieu_hall', h: 9.2 },
  { id: 'tuhieu_5', cx: -2620.8, cz: 3524.7, kind: 'tu_hieu_hall', h: 8.5 },
  { id: 'tuhieu_6', cx: -2650.0, cz: 3521.0, kind: 'tu_hieu_hall', h: 7.2 },
];

const MATCH_TOL_M = 2.0;

export function matchCentralSpec(ring: number[][]): CentralSpec | null {
  const c = ringCentre(ring);
  let best: CentralSpec | null = null;
  let bestD = MATCH_TOL_M;
  for (const spec of CENTRAL_SPECS) {
    const d = Math.hypot(c[0] - spec.cx, c[1] - spec.cz);
    if (d < bestD) {
      bestD = d;
      best = spec;
    }
  }
  return best;
}

export function centralOwns(ring: number[][]): boolean {
  return matchCentralSpec(ring) !== null;
}

// ---------------- Specific Google-Maps-referenced landmark builders ----------------

function buildSaigonMorin(S: Buf, lights: LightCollector, m: RingMetrics) {
  const cream = hex('#E8C574');
  const trim = hex('#f6f1e4');
  const plinth = hex('#c9bfae');
  const shutter = hex('#2D4A3E');
  const slateRoof = hex('#8C3B2B');
  const poolCol = hex('#4b8ca4');
  const deckCol = hex('#dfd5c0');
  const eaveH = 14.2;
  const ridgeH = 18.5;

  // Solid base courtyard terrace so cover.hit stays continuous
  drawBasePlinth(S, m, 0.85, plinth, deckCol, KIND.FLAT);

  const innerHole = shrinkRing(m.ring, 0.56, m.cx, m.cz);
  S.base = m.floorRise;
  S.kind = KIND.COLONIAL;
  S.prism(m.ring, m.floorY + 0.85, m.floorY + eaveH, cream, shade(slateRoof, 0.85), {
    holes: [innerHole],
    topKind: KIND.TILE,
  });

  // 4-sided pitched French-colonial roof wrapping the courtyard block
  drawCourtyardPitchedRoof(S, m.ring, innerHole, m.floorY + eaveH, m.floorY + ridgeH, slateRoof, trim, shade(trim, 0.85));

  // Outer French colonial colonnade, pilasters, green shutters, wrap-around cornice
  drawEdgeColonadeDetails(S, m, m.floorY + 0.85, m.floorY + eaveH, {
    bayWidth: 4.4,
    pilasterCol: trim,
    shutterCol: shutter,
    trimCol: trim,
    shutterW: 1.5,
    floors: 4,
    arcadeH: 3.7,
    floodLight: lights.warm,
  });

  // Grand corner entrance pavilion facing Lê Lợi – Hùng Vương chamfer
  const neEdge = m.edges.reduce((best, e) => (e.mid[0] - e.mid[1] > best.mid[0] - best.mid[1] ? e : best), m.edges[0]);
  if (neEdge) {
    S.kind = KIND.PLAIN;
    const pc = [neEdge.mid[0] + neEdge.out[0] * 0.25, neEdge.mid[1] + neEdge.out[1] * 0.25];
    S.box(pc[0], pc[1], m.floorY + 0.85, m.floorY + 4.2, Math.min(10, neEdge.len * 0.65), 0.7, neEdge.ang, trim);
    S.box(pc[0], pc[1], m.floorY + eaveH - 0.1, m.floorY + eaveH + 1.8, Math.min(11, neEdge.len * 0.6), 0.8, neEdge.ang, trim);
    lights.gold.box(pc[0], pc[1], m.floorY + 4.2, m.floorY + 4.5, Math.min(8.5, neEdge.len * 0.55), 0.12, neEdge.ang, [1, 1, 1]);
  }

  // Inner courtyard garden pool & palm planters
  S.kind = KIND.PLAIN;
  S.box(m.cx, m.cz, m.floorY + 0.85, m.floorY + 1.02, 30, 13, m.box.a, deckCol);
  S.box(m.cx, m.cz, m.floorY + 1.02, m.floorY + 1.08, 26, 9.5, m.box.a, poolCol);
  for (const sx of [-18, 18]) {
    for (const sz of [-7.5, 7.5]) {
      const [px, pz] = localPt(m, sx, sz);
      S.cyl(px, pz, m.floorY + 0.85, m.floorY + 1.4, 0.9, 1.0, 8, plinth);
      S.cyl(px, pz, m.floorY + 1.4, m.floorY + 3.2, 0.22, 0.15, 6, hex('#6a5544'));
      S.cyl(px, pz, m.floorY + 3.0, m.floorY + 4.6, 1.6, 0.2, 8, hex('#4f7c3c'));
    }
  }
}

function buildImperialHotel(S: Buf, lights: LightCollector, m: RingMetrics) {
  const podiumCol = hex('#8E352E');
  const granite = hex('#7A2C26');
  const towerWall = hex('#F4EFE6');
  const goldTrim = hex('#D99B26');
  const glass = hex('#48667d');
  const roofCol = hex('#D99B26');
  const y0 = m.floorY;

  // 3-storey grand stone podium on exact OSM ring
  S.base = m.floorRise;
  S.kind = KIND.PLAIN;
  S.prism(m.ring, m.baseY, y0 + 13.0, granite, podiumCol, { topKind: KIND.FLAT });
  S.prism(shrinkRing(m.ring, 1.0), y0 + 12.6, y0 + 13.6, goldTrim, shade(podiumCol, 0.85), { topKind: KIND.FLAT });

  drawEdgeColonadeDetails(S, m, y0, y0 + 12.6, {
    bayWidth: 5.2,
    pilasterCol: hex('#f2e9d2'),
    shutterCol: hex('#2d3e4a'),
    trimCol: goldTrim,
    floors: 3,
    arcadeH: 4.4,
    floodLight: lights.gold,
  });

  // Cruciform 16-storey symmetrical tower (strictly inside m.ring: 34 x 15 + 15 x 34)
  const wingL = Math.min(35, m.box.w * 0.78);
  const wingD = Math.min(15.5, m.box.d * 0.38);
  const shaftTop = y0 + 51.5;

  const arms: [number, number][] = [
    [wingL, wingD],
    [wingD, wingL * 0.92],
  ];
  S.kind = KIND.PLAIN;
  for (const [su, sv] of arms) {
    S.box(m.cx, m.cz, y0 + 13.0, shaftTop, su, sv, m.box.a, glass, { top: hex('#9a968c'), topKind: KIND.FLAT });
    // Vertical corner limestone piers
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        localBox(S, m, (sx * su) / 2, (sz * sv) / 2, y0 + 13.0, shaftTop + 0.5, 1.4, 1.4, towerWall);
      }
    }
    // Projecting horizontal imperial balcony bands every 2 floors
    for (let y = y0 + 16.5; y < shaftTop - 1.5; y += 6.8) {
      S.box(m.cx, m.cz, y - 0.25, y + 0.22, su + 0.55, sv + 0.55, m.box.a, towerWall);
      S.box(m.cx, m.cz, y + 0.22, y + 0.45, su + 0.58, sv + 0.58, m.box.a, goldTrim);
    }
  }
  // Core pier square
  S.box(m.cx, m.cz, y0 + 13.0, shaftTop + 0.4, wingD + 3.2, wingD + 3.2, m.box.a, towerWall);

  // Warm scattered tower window glow
  for (let y = y0 + 15.0; y < shaftTop - 3; y += 3.4) {
    lights.warm.box(m.cx, m.cz, y, y + 1.4, wingL + 0.12, 6.2, m.box.a, [1, 1, 1]);
    lights.warm.box(m.cx, m.cz, y, y + 1.4, 6.2, wingL * 0.92 + 0.12, m.box.a, [1, 1, 1]);
  }

  // Neo-Nguyễn double-tiered Royal Roof Crown (51.5 -> 60.0 m)
  S.box(m.cx, m.cz, shaftTop, shaftTop + 2.8, wingD + 2.0, wingD + 2.0, m.box.a, glass);
  S.joined(() => {
    S.kind = KIND.TILE;
    S.hip(m.cx, m.cz, wingD + 4.4, wingD + 4.4, m.box.a, shaftTop + 2.8, 3.0, roofCol, {
      flare: 0.42,
      over: 1.1,
      fascia: 0.28,
      fasciaCol: goldTrim,
      ridgeCol: hex('#f1d77a'),
      hips: true,
    });
    S.hip(m.cx, m.cz, wingD * 0.65, wingD * 0.65, m.box.a, shaftTop + 5.6, 2.9, shade(roofCol, 1.06), {
      flare: 0.45,
      over: 0.9,
      fascia: 0.24,
      fasciaCol: goldTrim,
      ridgeCol: hex('#f1d77a'),
      hips: true,
    });
  });
  S.kind = KIND.PLAIN;
  lights.gold.box(m.cx, m.cz, shaftTop + 2.3, shaftTop + 2.75, wingD + 2.3, wingD + 2.3, m.box.a, [1, 1, 1]);
  lights.red.box(m.cx, m.cz, y0 + 59.8, y0 + 60.3, 0.35, 0.35, 0, [1, 1, 1]);
}

function buildIndochinePalace(S: Buf, lights: LightCollector, m: RingMetrics) {
  const champagne = hex('#ede1c4');
  const ochre = hex('#d3b888');
  const trim = hex('#f5efe2');
  const bronze = hex('#4a3c32');
  const roofCol = hex('#7d4936');
  const y0 = m.floorY;

  // Stone podium + central U-courtyard deck
  drawBasePlinth(S, m, 0.9, hex('#c4b8a0'), hex('#dfd6c2'), KIND.FLAT);

  // U-shaped 17-vertex neoclassical tower body (0 -> 56.5 m)
  S.base = m.floorRise;
  S.kind = KIND.COLONIAL;
  S.prism(m.ring, y0 + 0.9, y0 + 56.5, champagne, shade(roofCol, 0.85), { topKind: KIND.TILE, parapet: 0.6 });

  // Ground podium fascia & upper cornice ribs along all outer edges
  S.kind = KIND.PLAIN;
  for (const edge of m.edges) {
    if (edge.len < 4) continue;
    const at = (along: number, out: number): [number, number] => [
      edge.p[0] + edge.tan[0] * along + edge.out[0] * out,
      edge.p[1] + edge.tan[1] * along + edge.out[1] * out,
    ];
    const midP = at(edge.len / 2, 0.1);
    S.box(midP[0], midP[1], y0 + 8.0, y0 + 8.8, edge.len, 0.24, edge.ang, trim);
    S.box(midP[0], midP[1], y0 + 55.6, y0 + 56.6, edge.len + 0.1, 0.28, edge.ang, trim);
    // Vertical ochre pilasters & recessed balcony rails every ~5m
    const bays = Math.max(1, Math.round(edge.len / 5.4));
    const bw = edge.len / bays;
    for (let k = 0; k <= bays; k++) {
      const pp = at(k * bw, 0.08);
      S.box(pp[0], pp[1], y0 + 0.9, y0 + 55.6, 0.52, 0.18, edge.ang, ochre);
    }
    for (let k = 0; k < bays; k++) {
      for (let y = y0 + 12.2; y < y0 + 54; y += 3.8) {
        const bp = at((k + 0.5) * bw, 0.08);
        S.box(bp[0], bp[1], y, y + 0.95, bw * 0.66, 0.14, edge.ang, bronze);
      }
    }
    if (edge.len >= 16) {
      const gp = at(edge.len / 2, 0.16);
      lights.gold.box(gp[0], gp[1], y0 + 55.8, y0 + 56.3, edge.len * 0.85, 0.06, edge.ang, [1, 1, 1]);
    }
  }

  // Three crowning hipped Indochine roof pavilions over the U-wings (56.5 -> 64.5 m)
  S.joined(() => {
    S.kind = KIND.TILE;
    const wingOffsets: [number, number, number, number][] = [
      [-m.box.w * 0.28, -m.box.d * 0.22, 22, 18],
      [m.box.w * 0.28, -m.box.d * 0.22, 22, 18],
      [0, m.box.d * 0.24, 34, 18],
    ];
    for (const [u, v, w, d] of wingOffsets) {
      const [px, pz] = localPt(m, u, v);
      S.box(px, pz, y0 + 56.5, y0 + 59.2, w - 2, d - 2, m.box.a, trim);
      S.hip(px, pz, w, d, m.box.a, y0 + 59.2, 5.3, roofCol, {
        flare: 0.3,
        over: 0.9,
        fascia: 0.25,
        fasciaCol: trim,
        ridgeCol: hex('#e5cb85'),
        hips: true,
      });
    }
  });
  S.kind = KIND.PLAIN;
  lights.red.box(m.cx, m.cz, y0 + 64.4, y0 + 64.9, 0.35, 0.35, 0, [1, 1, 1]);
}

function buildLaResidence(S: Buf, lights: LightCollector, m: RingMetrics) {
  // 1930s Streamline Moderne Art Deco white stucco mansion with curved bow & wrap-around decks
  const whiteStucco = hex('#f5f2ea');
  const creamBand = hex('#eae4d3');
  const decoGlass = hex('#3c4f59');
  const railDark = hex('#2a3136');
  const y0 = m.floorY;
  const h = 12.2;

  drawBasePlinth(S, m, 0.75, hex('#cfc9ba'), creamBand, KIND.FLAT);

  S.base = m.floorRise;
  S.kind = KIND.COLONIAL;
  S.prism(m.ring, y0 + 0.75, y0 + h, whiteStucco, hex('#d8d2c5'), { topKind: KIND.FLAT, parapet: 0.9 });

  // Horizontal Art Deco cantilevered deck slabs & continuous dark window ribbons along curved vertices
  S.kind = KIND.PLAIN;
  for (const edge of m.edges) {
    const at = (along: number, out: number): [number, number] => [
      edge.p[0] + edge.tan[0] * along + edge.out[0] * out,
      edge.p[1] + edge.tan[1] * along + edge.out[1] * out,
    ];
    for (const flY of [y0 + 4.4, y0 + 8.3]) {
      const slab = at(edge.len / 2, 0.24);
      S.box(slab[0], slab[1], flY - 0.14, flY + 0.1, edge.len + 0.4, 0.48, edge.ang, whiteStucco);
      const rail = at(edge.len / 2, 0.44);
      S.box(rail[0], rail[1], flY + 0.72, flY + 0.82, edge.len + 0.4, 0.06, edge.ang, railDark);
      const band = at(edge.len / 2, 0.04);
      S.box(band[0], band[1], flY + 1.0, flY + 2.6, edge.len * 0.86, 0.08, edge.ang, decoGlass);
    }
    const crown = at(edge.len / 2, 0.16);
    S.box(crown[0], crown[1], y0 + h - 0.25, y0 + h + 0.15, edge.len + 0.2, 0.3, edge.ang, creamBand);
    if (edge.len > 6) {
      const lp = at(edge.len / 2, 0.2);
      lights.warm.box(lp[0], lp[1], y0 + 4.1, y0 + 4.25, edge.len * 0.8, 0.04, edge.ang, [1, 1, 1]);
    }
  }
  // Central stepped Art Deco penthouse / flagpole turret
  S.box(m.cx, m.cz, y0 + h, y0 + 13.8, 11, 8, m.box.a, whiteStucco, { top: creamBand, topKind: KIND.FLAT });
  S.cyl(m.cx, m.cz, y0 + 13.8, y0 + 17.2, 0.09, 0.05, 6, hex('#d4d8dc'));
}

function buildSilkPath(S: Buf, lights: LightCollector, m: RingMetrics) {
  // French Château wings with dark slate Mansard roof over the 60-vertex OSM plan
  const limestone = hex('#ede3ce');
  const baseStone = hex('#d2c6b0');
  const mansardSlate = hex('#3d4248');
  const trim = hex('#f7f2e7');
  const y0 = m.floorY;

  drawBasePlinth(S, m, 0.8, baseStone, hex('#dfd7c5'), KIND.FLAT);
  S.base = m.floorRise;
  S.kind = KIND.COLONIAL;
  S.prism(m.ring, y0 + 0.8, y0 + 14.5, limestone, shade(mansardSlate, 0.85), { topKind: KIND.FLAT });

  // Dark charcoal Mansard roof tier tapering smoothly inward (14.5 -> 19.5 m)
  S.kind = KIND.TILE;
  S.prism(m.ring, y0 + 14.5, y0 + 19.5, mansardSlate, shade(mansardSlate, 0.78), {
    scaleTop: 0.9,
    centre: [m.cx, m.cz],
    topKind: KIND.FLAT,
    parapet: 0.35,
  });

  drawEdgeColonadeDetails(S, m, y0 + 0.8, y0 + 14.5, {
    bayWidth: 5.0,
    pilasterCol: trim,
    shutterCol: hex('#34484d'),
    trimCol: trim,
    floors: 3,
    arcadeH: 4.5,
    floodLight: lights.warm,
  });

  // Dormer gables along straight long edges
  S.kind = KIND.PLAIN;
  for (const edge of m.edges) {
    if (edge.len < 12) continue;
    const count = Math.max(1, Math.floor(edge.len / 8));
    for (let k = 0; k < count; k++) {
      const along = ((k + 0.5) * edge.len) / count;
      const dp: [number, number] = [
        edge.p[0] + edge.tan[0] * along - edge.out[0] * 1.1,
        edge.p[1] + edge.tan[1] * along - edge.out[1] * 1.1,
      ];
      S.box(dp[0], dp[1], y0 + 14.8, y0 + 17.5, 2.2, 1.4, edge.ang, trim, { top: mansardSlate });
      S.box(dp[0], dp[1], y0 + 15.2, y0 + 16.9, 1.4, 1.48, edge.ang, hex('#2c3940'));
    }
  }
}

function buildTruongTienPlaza(S: Buf, lights: LightCollector, m: RingMetrics) {
  // Curved corner riverfront mall right at Cầu Trường Tiền north approach
  const graniteBase = hex('#5b5e63');
  const champagne = hex('#e4d5b7');
  const glass = hex('#4b6d86');
  const crimson = hex('#b82a34');
  const y0 = m.floorY;

  S.base = m.floorRise;
  S.kind = KIND.PLAIN;
  S.prism(m.ring, m.baseY, y0 + 5.2, graniteBase, champagne, { topKind: KIND.FLAT });
  S.prism(m.ring, y0 + 5.2, y0 + 16.2, glass, hex('#96999e'), { topKind: KIND.FLAT, parapet: 0.7 });

  // Horizontal champagne fascia ribbons + vertical ribs along the curved corner
  for (const edge of m.edges) {
    const at = (along: number, out: number): [number, number] => [
      edge.p[0] + edge.tan[0] * along + edge.out[0] * out,
      edge.p[1] + edge.tan[1] * along + edge.out[1] * out,
    ];
    for (const bandY of [y0 + 5.2, y0 + 9.0, y0 + 12.6, y0 + 16.2]) {
      const bp = at(edge.len / 2, 0.14);
      S.box(bp[0], bp[1], bandY - 0.35, bandY + 0.35, edge.len + 0.15, 0.28, edge.ang, champagne);
    }
    const fins = Math.max(1, Math.round(edge.len / 4.0));
    for (let k = 0; k <= fins; k++) {
      const fp = at((edge.len * k) / fins, 0.1);
      S.box(fp[0], fp[1], y0 + 5.2, y0 + 16.4, 0.28, 0.22, edge.ang, hex('#cdd2d6'));
    }
    if (edge.len > 6) {
      const gp = at(edge.len / 2, 0.22);
      lights.gold.box(gp[0], gp[1], y0 + 16.0, y0 + 16.35, edge.len * 0.9, 0.08, edge.ang, [1, 1, 1]);
      if (edge.out[1] > 0.2) {
        S.box(gp[0], gp[1], y0 + 16.4, y0 + 17.8, Math.min(edge.len * 0.6, 12), 0.22, edge.ang, crimson);
        lights.red.box(gp[0], gp[1], y0 + 16.6, y0 + 17.6, Math.min(edge.len * 0.52, 10), 0.26, edge.ang, [1, 1, 1]);
      }
    }
  }
  // Rooftop skylight drum
  S.prism(shrinkRing(m.ring, 0.55, m.cx, m.cz), y0 + 16.2, y0 + 18.2, champagne, glass, { topKind: KIND.FLAT });
}

function buildPostOffice(S: Buf, lights: LightCollector, m: RingMetrics) {
  const ivory = hex('#f1ede2');
  const trim = hex('#dad4c6');
  const glass = hex('#4a667c');
  const y0 = m.floorY;

  S.base = m.floorRise;
  S.kind = KIND.COLONIAL;
  S.prism(m.ring, m.baseY, y0 + 18.5, ivory, trim, { topKind: KIND.FLAT, parapet: 0.7 });

  drawEdgeColonadeDetails(S, m, y0, y0 + 18.5, {
    bayWidth: 4.5,
    pilasterCol: hex('#f7f4ec'),
    shutterCol: glass,
    trimCol: hex('#e5dfd0'),
    floors: 4,
    arcadeH: 4.5,
    floodLight: lights.warm,
  });

  // Corner clock/telecom tower shaft + spire up to 28.5 m
  const [tx, tz] = localPt(m, -m.box.w * 0.24, -m.box.d * 0.16);
  S.kind = KIND.PLAIN;
  S.box(tx, tz, y0 + 18.5, y0 + 25.5, 9.5, 8.5, m.box.a, ivory, { top: trim, topKind: KIND.FLAT });
  S.box(tx, tz, y0 + 22.8, y0 + 24.4, 9.7, 8.7, m.box.a, hex('#2f4c73'));
  lights.cool.box(tx, tz, y0 + 23.0, y0 + 24.2, 9.8, 8.8, m.box.a, [1, 1, 1]);
  S.cyl(tx, tz, y0 + 25.5, y0 + 28.6, 0.16, 0.05, 6, hex('#ced3d8'));
}

function buildLearningCenter(S: Buf, lights: LightCollector, m: RingMetrics) {
  // Trung tâm Học liệu ĐH Huế: warm sandstone volume + curved/angled blue glass reading atrium + white brise-soleil
  const sandstone = hex('#dfd1b8');
  const whiteRib = hex('#f3efe6');
  const glass = hex('#496a84');
  const y0 = m.floorY;

  S.base = m.floorRise;
  S.kind = KIND.MODERN;
  S.prism(m.ring, m.baseY, y0 + 21.2, sandstone, hex('#b9b4aa'), { topKind: KIND.FLAT });

  // Overhanging sculptural roof slab
  S.kind = KIND.PLAIN;
  S.prism(offsetRing(m.ring, 0.35), y0 + 21.2, y0 + 23.8, whiteRib, hex('#c8c3b8'), { topKind: KIND.FLAT, parapet: 0.4 });

  for (const edge of m.edges) {
    const at = (along: number, out: number): [number, number] => [
      edge.p[0] + edge.tan[0] * along + edge.out[0] * out,
      edge.p[1] + edge.tan[1] * along + edge.out[1] * out,
    ];
    // Glazed reading curtain bay + horizontal brise-soleil louvers
    const gp = at(edge.len / 2, 0.06);
    S.box(gp[0], gp[1], y0 + 4.2, y0 + 20.5, edge.len * 0.78, 0.1, edge.ang, glass);
    for (let ly = y0 + 5.6; ly < y0 + 20.4; ly += 2.2) {
      const lp = at(edge.len / 2, 0.18);
      S.box(lp[0], lp[1], ly, ly + 0.18, edge.len * 0.82, 0.34, edge.ang, whiteRib);
    }
    const fp = at(edge.len / 2, 0.22);
    lights.warm.box(fp[0], fp[1], y0 + 20.8, y0 + 21.1, edge.len * 0.75, 0.06, edge.ang, [1, 1, 1]);
  }
}

function buildCityHall(S: Buf, lights: LightCollector, m: RingMetrics) {
  // UBND TP Huế: wide symmetrical French colonial civic palace
  const cream = hex('#efe0b4');
  const trim = hex('#f6f1e4');
  const roofCol = hex('#9a4834');
  const y0 = m.floorY;

  drawBasePlinth(S, m, 0.9, hex('#c4b9a4'), hex('#dad2c0'), KIND.FLAT);
  S.base = m.floorRise;
  S.kind = KIND.COLONIAL;
  S.prism(m.ring, y0 + 0.9, y0 + 11.2, cream, shade(roofCol, 0.85), { topKind: KIND.TILE });

  drawEdgeColonadeDetails(S, m, y0 + 0.9, y0 + 11.2, {
    bayWidth: 4.5,
    pilasterCol: trim,
    shutterCol: hex('#2d4a3a'),
    trimCol: trim,
    floors: 3,
    arcadeH: 3.6,
    floodLight: lights.warm,
  });

  // Hipped roofs along central pavilion & two flanking wings wrapped in S.joined
  S.joined(() => {
    S.kind = KIND.TILE;
    for (const [u, w, d, rh] of [
      [0, 32, 19, 3.8],
      [-32, 28, 16, 3.2],
      [32, 28, 16, 3.2],
    ] as [number, number, number, number][]) {
      const [px, pz] = localPt(m, u, 0);
      S.hip(px, pz, w, d, m.box.a, y0 + 11.2, rh, roofCol, {
        flare: 0.25,
        over: 0.85,
        fascia: 0.24,
        fasciaCol: trim,
        ridgeCol: hex('#e8cf86'),
        hips: true,
      });
    }
  });
  // Central ceremonial flagpole
  S.kind = KIND.PLAIN;
  S.cyl(m.cx, m.cz, y0 + 14.8, y0 + 21.0, 0.1, 0.05, 6, hex('#d8dce0'));
  S.box(m.cx + 0.7, m.cz, y0 + 19.6, y0 + 20.8, 1.5, 0.06, 0, hex('#d42428'));
}

function buildCulturalHall(S: Buf, lights: LightCollector, m: RingMetrics) {
  // Nhà Văn hóa Huế: modernist portico, concrete fins, pitched civic hall roof
  const ochre = hex('#dfd1b2');
  const whiteFin = hex('#f2eee4');
  const roofCol = hex('#7c4333');
  const y0 = m.floorY;

  S.base = m.floorRise;
  S.kind = KIND.CIVIC;
  S.prism(m.ring, m.baseY, y0 + 12.8, ochre, shade(roofCol, 0.85), { topKind: KIND.TILE });

  S.kind = KIND.PLAIN;
  for (const edge of m.edges) {
    if (edge.len < 6) continue;
    const fins = Math.max(2, Math.round(edge.len / 2.8));
    for (let k = 0; k <= fins; k++) {
      const along = (edge.len * k) / fins;
      const fp: [number, number] = [
        edge.p[0] + edge.tan[0] * along + edge.out[0] * 0.16,
        edge.p[1] + edge.tan[1] * along + edge.out[1] * 0.16,
      ];
      S.box(fp[0], fp[1], y0 + 3.8, y0 + 12.8, 0.24, 0.34, edge.ang, whiteFin);
    }
    const gp: [number, number] = [edge.mid[0] + edge.out[0] * 0.2, edge.mid[1] + edge.out[1] * 0.2];
    lights.gold.box(gp[0], gp[1], y0 + 12.3, y0 + 12.7, edge.len * 0.8, 0.06, edge.ang, [1, 1, 1]);
  }
  S.joined(() => {
    S.kind = KIND.TILE;
    S.hip(m.cx, m.cz, Math.min(38, m.box.w * 0.82), Math.min(26, m.box.d * 0.8), m.box.a, y0 + 12.8, 3.7, roofCol, {
      flare: 0.2,
      over: 0.8,
      fascia: 0.25,
      fasciaCol: whiteFin,
      ridgeCol: hex('#dfd4bc'),
      hips: true,
    });
  });
}

function buildMuongThanh(S: Buf, lights: LightCollector, m: RingMetrics) {
  const sandstone = hex('#d5bc96');
  const walnut = hex('#5e4637');
  const ivory = hex('#eee6d6');
  const glass = hex('#4a667b');
  const y0 = m.floorY;

  S.base = m.floorRise;
  S.kind = KIND.PLAIN;
  S.prism(m.ring, m.baseY, y0 + 6.0, walnut, sandstone, { topKind: KIND.FLAT });
  S.prism(shrinkRing(m.ring, 0.95, m.cx, m.cz), y0 + 6.0, y0 + 24.4, sandstone, ivory, { topKind: KIND.FLAT });

  // Recessed balcony grid + dark glass along outer facades
  for (const edge of m.edges) {
    if (edge.len < 6) continue;
    const bays = Math.max(2, Math.round(edge.len / 4.2));
    const bw = edge.len / bays;
    for (let fl = 0, y = y0 + 6.4; y < y0 + 23.8; fl++, y += 3.0) {
      const sp: [number, number] = [edge.mid[0] + edge.out[0] * 0.08, edge.mid[1] + edge.out[1] * 0.08];
      S.box(sp[0], sp[1], y - 0.14, y + 0.1, edge.len * 0.94, 0.22, edge.ang, ivory);
      for (let k = 0; k < bays; k++) {
        const along = (k + 0.5) * bw;
        const wp: [number, number] = [
          edge.p[0] + edge.tan[0] * along + edge.out[0] * 0.04,
          edge.p[1] + edge.tan[1] * along + edge.out[1] * 0.04,
        ];
        S.box(wp[0], wp[1], y + 0.15, y + 2.35, bw * 0.68, 0.08, edge.ang, glass);
        if ((fl + k) % 3 === 0) {
          lights.warm.box(wp[0], wp[1], y + 0.25, y + 2.1, bw * 0.56, 0.1, edge.ang, [1, 1, 1]);
        }
      }
    }
  }
  // Sky lounge crown + chamfered royal roof
  S.box(m.cx, m.cz, y0 + 24.4, y0 + 26.2, m.box.w * 0.72, m.box.d * 0.72, m.box.a, glass);
  S.joined(() => {
    S.kind = KIND.TILE;
    S.hip(m.cx, m.cz, m.box.w * 0.76, m.box.d * 0.76, m.box.a, y0 + 26.2, 2.3, hex('#7a4132'), {
      flare: 0.3,
      over: 0.75,
      fascia: 0.22,
      fasciaCol: hex('#e2c16b'),
      hips: true,
    });
  });
  lights.gold.box(m.cx, m.cz, y0 + 24.2, y0 + 24.6, m.box.w * 0.78, m.box.d * 0.78, m.box.a, [1, 1, 1]);
}

function buildCenturyRiverside(S: Buf, lights: LightCollector, m: RingMetrics) {
  // L-shaped riverfront resort hotel (23.5 m) with horizontal continuous balconies & terracotta roof
  const ivory = hex('#efeae0');
  const trim = hex('#f7f4ed');
  const glass = hex('#48687e');
  const roofCol = hex('#944b36');
  const y0 = m.floorY;

  S.base = m.floorRise;
  S.kind = KIND.MODERN;
  S.prism(m.ring, m.baseY, y0 + 20.0, ivory, shade(roofCol, 0.85), { topKind: KIND.TILE, parapet: 0.65 });

  S.kind = KIND.PLAIN;
  for (const edge of m.edges) {
    if (edge.len < 6) continue;
    for (let y = y0 + 3.8; y < y0 + 19.5; y += 3.2) {
      const bp: [number, number] = [edge.mid[0] + edge.out[0] * 0.04, edge.mid[1] + edge.out[1] * 0.04];
      S.box(bp[0], bp[1], y - 0.12, y + 0.12, edge.len, 0.24, edge.ang, trim);
      const wp: [number, number] = [edge.mid[0] + edge.out[0] * 0.02, edge.mid[1] + edge.out[1] * 0.02];
      S.box(wp[0], wp[1], y + 0.8, y + 2.6, edge.len * 0.84, 0.06, edge.ang, glass);
    }
    const lp: [number, number] = [edge.mid[0] + edge.out[0] * 0.06, edge.mid[1] + edge.out[1] * 0.06];
    lights.warm.box(lp[0], lp[1], y0 + 19.5, y0 + 19.9, edge.len * 0.85, 0.05, edge.ang, [1, 1, 1]);
  }

  placeSafeWingHips(S, m, y0 + 20.0, 3.4, roofCol, trim, 0.35);
}

/**
 * Places hipped terracotta roofs strictly inside `m.ring`:
 * - On nearly-rectangular plans (`rectness >= 0.78`), places a single OBB hip if verified inside `m.ring`.
 * - On concave L/U/C plans, places pitched wing hips along major edges pushed inward and verified by `boxInsideRing`
 *   so roofs never bridge across inner courtyards or neighboring buildings.
 */
function placeSafeWingHips(
  S: Buf,
  m: RingMetrics,
  eaveY: number,
  roofH: number,
  roofCol: number[],
  fasciaCol: number[],
  over = 0.45,
) {
  const rectness = m.area / Math.max(1, m.box.w * m.box.d);
  S.joined(() => {
    S.kind = KIND.TILE;
    if (
      rectness >= 0.78 &&
      boxInsideRing(m.cx, m.cz, m.box.w * 0.86 + over * 2, m.box.d * 0.86 + over * 2, m.box.a, m.ring, 0.25)
    ) {
      S.hip(m.cx, m.cz, m.box.w * 0.86, m.box.d * 0.86, m.box.a, eaveY, roofH, roofCol, {
        flare: 0.22,
        over,
        fascia: 0.24,
        fasciaCol,
        ridgeCol: hex('#e4cb86'),
        hips: true,
      });
      return;
    }

    const placed: [number, number][] = [];
    const sorted = [...m.edges].filter((e) => e.len >= 12).sort((a, b) => b.len - a.len);
    for (const edge of sorted) {
      for (const wingD of [11.0, 8.5, 6.5]) {
        const wingL = Math.min(edge.len * 0.72, 34);
        const px = edge.mid[0] - edge.out[0] * (wingD * 0.5 + 1.4);
        const pz = edge.mid[1] - edge.out[1] * (wingD * 0.5 + 1.4);
        if (placed.some(([qx, qz]) => Math.hypot(px - qx, pz - qz) < wingD * 0.95)) continue;
        if (boxInsideRing(px, pz, wingL + over * 2, wingD + over * 2, edge.ang, m.ring, 0.35)) {
          placed.push([px, pz]);
          S.hip(px, pz, wingL, wingD, edge.ang, eaveY, Math.min(roofH, wingD * 0.32), roofCol, {
            flare: 0.18,
            over,
            fascia: 0.22,
            fasciaCol,
            ridgeCol: hex('#e4cb86'),
            hips: true,
          });
          break;
        }
      }
    }
  });
}

function buildHuongGiang(S: Buf, lights: LightCollector, m: RingMetrics) {
  // Hương Giang Hotel Resort & Spa: Ngô Viết Thụ modernist crisp horizontal concrete balconies & warm wood accents
  const white = hex('#f2efe6');
  const woodAccent = hex('#8b5c3c');
  const glass = hex('#4a697e');
  const y0 = m.floorY;

  S.base = m.floorRise;
  S.kind = KIND.MODERN;
  S.prism(m.ring, m.baseY, y0 + 22.0, white, hex('#9b958a'), { topKind: KIND.FLAT });

  S.kind = KIND.PLAIN;
  for (const edge of m.edges) {
    if (edge.len < 6) continue;
    for (let y = y0 + 4.0; y < y0 + 21.5; y += 3.5) {
      const bp: [number, number] = [edge.mid[0] + edge.out[0] * 0.25, edge.mid[1] + edge.out[1] * 0.25];
      S.box(bp[0], bp[1], y - 0.14, y + 0.12, edge.len + 0.2, 0.5, edge.ang, white);
      S.box(edge.mid[0] + edge.out[0] * 0.05, edge.mid[1] + edge.out[1] * 0.05, y + 0.7, y + 2.7, edge.len * 0.85, 0.08, edge.ang, glass);
    }
    const fp: [number, number] = [edge.mid[0] + edge.out[0] * 0.15, edge.mid[1] + edge.out[1] * 0.15];
    S.box(fp[0], fp[1], y0 + 21.8, y0 + 22.6, edge.len + 0.4, 0.45, edge.ang, woodAccent);
    lights.warm.box(fp[0], fp[1], y0 + 21.5, y0 + 21.8, edge.len * 0.8, 0.08, edge.ang, [1, 1, 1]);
  }
  S.box(m.cx, m.cz, y0 + 22.0, y0 + 25.0, m.box.w * 0.58, m.box.d * 0.58, m.box.a, white, { top: hex('#7b4c39'), topKind: KIND.TILE });
}

function buildSenna(S: Buf, lights: LightCollector, m: RingMetrics) {
  // Senna Hue Hotel: Indochine ochre-ivory colonial hotel with arched portico & dark tiled pavilion roofs
  const ochre = hex('#ebd8ad');
  const trim = hex('#f6f0e2');
  const shutter = hex('#2c4d3e');
  const roofCol = hex('#6b4135');
  const y0 = m.floorY;

  S.base = m.floorRise;
  S.kind = KIND.COLONIAL;
  S.prism(m.ring, m.baseY, y0 + 18.8, ochre, shade(roofCol, 0.85), { topKind: KIND.TILE });

  drawEdgeColonadeDetails(S, m, y0, y0 + 18.8, {
    bayWidth: 4.8,
    pilasterCol: trim,
    shutterCol: shutter,
    trimCol: trim,
    floors: 5,
    arcadeH: 4.0,
    balconyCols: hex('#3b3632'),
    floodLight: lights.warm,
  });

  S.joined(() => {
    S.kind = KIND.TILE;
    S.hip(m.cx, m.cz, m.box.w * 0.94, m.box.d * 0.94, m.box.a, y0 + 18.8, 4.2, roofCol, {
      flare: 0.25,
      over: 0.85,
      fascia: 0.25,
      fasciaCol: trim,
      ridgeCol: hex('#e2c77d'),
      hips: true,
    });
  });
}

function buildHospitalModern(S: Buf, lights: LightCollector, m: RingMetrics, h: number, variant = 0) {
  // Clean clinical white cladding + medical blue ribbon glazing + horizontal sun-louvers + rooftop medical cross
  const white = hex('#F8F9FA');
  const silver = hex('#c9d0d8');
  const tealGlass = hex('#2A6F97');
  const redCross = hex('#d2282f');
  const y0 = m.floorY;

  S.base = m.floorRise;
  S.kind = KIND.PLAIN;
  S.prism(m.ring, m.baseY, y0 + h - 2.4, white, hex('#b6bdc6'), { topKind: KIND.FLAT, parapet: 0.8 });

  for (const edge of m.edges) {
    if (edge.len < 5) continue;
    for (let y = y0 + 4.2; y < y0 + h - 3.2; y += 3.8) {
      const gp: [number, number] = [edge.mid[0] + edge.out[0] * 0.05, edge.mid[1] + edge.out[1] * 0.05];
      S.box(gp[0], gp[1], y + 0.5, y + 2.45, edge.len * 0.88, 0.08, edge.ang, tealGlass);
      const lp: [number, number] = [edge.mid[0] + edge.out[0] * 0.16, edge.mid[1] + edge.out[1] * 0.16];
      S.box(lp[0], lp[1], y + 2.45, y + 2.65, edge.len * 0.9, 0.28, edge.ang, silver);
    }
    if (edge.len > 15) {
      const cp: [number, number] = [edge.mid[0] + edge.out[0] * 0.16, edge.mid[1] + edge.out[1] * 0.16];
      lights.cool.box(cp[0], cp[1], y0 + h - 2.8, y0 + h - 2.5, edge.len * 0.72, 0.06, edge.ang, [1, 1, 1]);
    }
  }
  // Rooftop mechanical penthouse
  S.prism(shrinkRing(m.ring, 0.55, m.cx, m.cz), y0 + h - 2.4, y0 + h, silver, hex('#8d949c'), { topKind: KIND.FLAT });

  // Helipad / Red Cross beacon on primary high-tech medical towers
  if (variant === 1 || variant === 2) {
    S.box(m.cx, m.cz, y0 + h, y0 + h + 0.16, 12, 12, m.box.a, hex('#586068'));
    S.box(m.cx, m.cz, y0 + h + 0.16, y0 + h + 0.24, 5.2, 1.5, m.box.a, redCross);
    S.box(m.cx, m.cz, y0 + h + 0.16, y0 + h + 0.24, 1.5, 5.2, m.box.a, redCross);
    lights.red.box(m.cx, m.cz, y0 + h + 0.25, y0 + h + 0.35, 1.8, 1.8, m.box.a, [1, 1, 1]);
  }
}

function buildHospitalColonial(S: Buf, lights: LightCollector, m: RingMetrics, h: number) {
  const yellow = hex('#efe0b0');
  const trim = hex('#f6f1e4');
  const roofCol = hex('#9c4a35');
  const y0 = m.floorY;

  drawBasePlinth(S, m, 0.75, hex('#cfc4ae'), hex('#dfd7c5'), KIND.FLAT);
  S.base = m.floorRise;
  S.kind = KIND.COLONIAL;

  const eaveH = h - 2.6;
  S.prism(m.ring, y0 + 0.75, y0 + eaveH, yellow, shade(roofCol, 0.85), { topKind: KIND.TILE, parapet: 0.55 });
  placeSafeWingHips(S, m, y0 + eaveH, 2.6, roofCol, trim, 0.35);

  drawEdgeColonadeDetails(S, m, y0 + 0.75, y0 + eaveH, {
    bayWidth: 4.5,
    pilasterCol: trim,
    shutterCol: hex('#2e4b3e'),
    trimCol: trim,
    floors: Math.max(2, Math.round((h - 3) / 3.6)),
    arcadeH: 3.6,
    floodLight: lights.warm,
  });
}

function buildSongPlatform(S: Buf, lights: LightCollector, m: RingMetrics) {
  // Sống Platform: sculpted contemporary sandstone & bronze-ribbed mall with glazed atrium & vertical fins
  const stone = hex('#e2d6c2');
  const bronze = hex('#7a5b3e');
  const glass = hex('#486880');
  const y0 = m.floorY;
  const h = 30.5;

  S.base = m.floorRise;
  S.kind = KIND.PLAIN;
  S.prism(m.ring, m.baseY, y0 + 5.8, bronze, stone, { topKind: KIND.FLAT });
  S.prism(m.ring, y0 + 5.8, y0 + h - 2.5, stone, hex('#8f9499'), { topKind: KIND.FLAT, parapet: 0.8 });

  for (const edge of m.edges) {
    if (edge.len < 6) continue;
    const gp: [number, number] = [edge.mid[0] + edge.out[0] * 0.08, edge.mid[1] + edge.out[1] * 0.08];
    S.box(gp[0], gp[1], y0 + 6.5, y0 + h - 4.5, edge.len * 0.78, 0.1, edge.ang, glass);
    const fins = Math.max(3, Math.round(edge.len / 2.2));
    for (let k = 0; k <= fins; k++) {
      const along = (edge.len * k) / fins;
      const fp: [number, number] = [
        edge.p[0] + edge.tan[0] * along + edge.out[0] * 0.2,
        edge.p[1] + edge.tan[1] * along + edge.out[1] * 0.2,
      ];
      S.box(fp[0], fp[1], y0 + 5.8, y0 + h - 2.6, 0.22, 0.36, edge.ang, bronze);
    }
    lights.gold.box(gp[0], gp[1], y0 + h - 3.2, y0 + h - 2.7, edge.len * 0.82, 0.14, edge.ang, [1, 1, 1]);
  }
  S.prism(shrinkRing(m.ring, 0.58, m.cx, m.cz), y0 + h - 2.5, y0 + h, bronze, hex('#6a6e72'), { topKind: KIND.FLAT });
}

function buildCivicColonialComplex(
  S: Buf,
  lights: LightCollector,
  m: RingMetrics,
  wallCol: number[],
  roofCol: number[],
  eaveH: number,
  ridgeH: number,
  floors: number,
) {
  const trim = hex('#f6f1e4');
  const y0 = m.floorY;

  drawBasePlinth(S, m, 0.75, hex('#c4b9a4'), hex('#dfd8c6'), KIND.FLAT);
  S.base = m.floorRise;
  S.kind = KIND.COLONIAL;
  S.prism(m.ring, y0 + 0.75, y0 + eaveH, wallCol, shade(roofCol, 0.85), { topKind: KIND.TILE, parapet: 0.55 });

  drawEdgeColonadeDetails(S, m, y0 + 0.75, y0 + eaveH, {
    bayWidth: 4.5,
    pilasterCol: trim,
    shutterCol: hex('#2d493c'),
    trimCol: trim,
    floors,
    arcadeH: 3.6,
    floodLight: lights.warm,
  });

  placeSafeWingHips(S, m, y0 + eaveH, ridgeH - eaveH, roofCol, trim, 0.35);
}

function buildCityLibrary(S: Buf, lights: LightCollector, m: RingMetrics) {
  const stone = hex('#e4d5bb');
  const terraFin = hex('#a45a44');
  const glass = hex('#4b6d85');
  const y0 = m.floorY;

  S.base = m.floorRise;
  S.kind = KIND.MODERN;
  S.prism(m.ring, m.baseY, y0 + 20.5, stone, hex('#a8a39b'), { topKind: KIND.FLAT, parapet: 0.8 });

  S.kind = KIND.PLAIN;
  for (const edge of m.edges) {
    if (edge.len < 6) continue;
    const gp: [number, number] = [edge.mid[0] + edge.out[0] * 0.08, edge.mid[1] + edge.out[1] * 0.08];
    S.box(gp[0], gp[1], y0 + 4.0, y0 + 18.8, edge.len * 0.72, 0.1, edge.ang, glass);
    const fins = Math.max(2, Math.round(edge.len / 3.2));
    for (let k = 0; k <= fins; k++) {
      const along = (edge.len * k) / fins;
      const fp: [number, number] = [
        edge.p[0] + edge.tan[0] * along + edge.out[0] * 0.18,
        edge.p[1] + edge.tan[1] * along + edge.out[1] * 0.18,
      ];
      S.box(fp[0], fp[1], y0 + 3.5, y0 + 19.8, 0.24, 0.34, edge.ang, terraFin);
    }
    lights.warm.box(gp[0], gp[1], y0 + 19.8, y0 + 20.3, edge.len * 0.75, 0.08, edge.ang, [1, 1, 1]);
  }
  S.prism(shrinkRing(m.ring, 0.62, m.cx, m.cz), y0 + 20.5, y0 + 23.0, stone, hex('#8d8982'), { topKind: KIND.FLAT });
}

function buildFrancisXavierChurch(S: Buf, lights: LightCollector, m: RingMetrics) {
  // Giáo xứ Phanxicô Xavier: cream-ivory Neo-Gothic nave & curved apse + slate pitched roof + front bell tower (24 m)
  const stone = hex('#ece5d6');
  const trim = hex('#f6f2e8');
  const slate = hex('#454c54');
  const y0 = m.floorY;

  S.base = m.floorRise;
  S.kind = KIND.CIVIC;
  S.prism(m.ring, m.baseY, y0 + 11.0, stone, shade(slate, 0.88), { topKind: KIND.TILE });

  S.joined(() => {
    S.kind = KIND.TILE;
    S.hip(m.cx, m.cz, m.box.w * 0.82, m.box.d * 0.82, m.box.a, y0 + 11.0, 4.2, slate, {
      over: 0.6,
      fascia: 0.22,
      fasciaCol: trim,
      ridgeCol: hex('#cfd5dc'),
      hips: true,
    });
  });

  // Bell tower rising cleanly at the NE entrance end
  S.kind = KIND.PLAIN;
  const [bx, bz] = localPt(m, -m.box.w * 0.34, 0);
  S.box(bx, bz, y0 + 11.0, y0 + 20.5, 6.2, 6.2, m.box.a, stone, { top: trim });
  S.box(bx, bz, y0 + 15.5, y0 + 19.2, 2.2, 6.4, m.box.a, hex('#2d3740'));
  S.box(bx, bz, y0 + 15.5, y0 + 19.2, 6.4, 2.2, m.box.a, hex('#2d3740'));
  S.box(bx, bz, y0 + 20.5, y0 + 24.8, 5.2, 5.2, m.box.a, slate, { taper: 0.12 });
  // Cross finial
  S.box(bx, bz, y0 + 24.8, y0 + 26.8, 0.2, 0.2, m.box.a, hex('#e8cf7a'));
  S.box(bx, bz, y0 + 25.7, y0 + 25.95, 1.1, 0.2, m.box.a, hex('#e8cf7a'));
  lights.gold.box(bx, bz, y0 + 16.0, y0 + 18.8, 1.8, 6.5, m.box.a, [1, 1, 1]);
}

function buildLieuQuan(S: Buf, lights: LightCollector, m: RingMetrics) {
  // TT Văn hóa Phật giáo Liễu Quán: double-tiered traditional Buddhist cultural hall with golden ridge
  const ochre = hex('#ebd8a6');
  const trim = hex('#f4ead0');
  const tile = hex('#9a5234');
  const gold = hex('#e5c364');
  const y0 = m.floorY;

  S.base = m.floorRise;
  S.kind = KIND.CIVIC;
  S.prism(m.ring, m.baseY, y0 + 8.5, ochre, shade(tile, 0.85), { topKind: KIND.TILE });

  S.joined(() => {
    S.kind = KIND.TILE;
    S.hip(m.cx, m.cz, m.box.w * 0.96, m.box.d * 0.96, m.box.a, y0 + 8.5, 2.5, tile, {
      flare: 0.35,
      over: 1.0,
      fascia: 0.24,
      fasciaCol: trim,
      ridgeCol: gold,
      hips: true,
    });
    S.hip(m.cx, m.cz, m.box.w * 0.56, m.box.d * 0.56, m.box.a, y0 + 11.0, 2.4, tile, {
      flare: 0.4,
      over: 0.9,
      fascia: 0.22,
      fasciaCol: trim,
      ridgeCol: gold,
      hips: true,
    });
  });
  S.kind = KIND.PLAIN;
  lights.gold.box(m.cx, m.cz, y0 + 8.2, y0 + 8.5, m.box.w * 0.72, m.box.d * 0.72, m.box.a, [1, 1, 1]);
}

// ---------------- Additional Google-Maps-referenced Central Huế Builders ----------------

function buildCaodaiTemple(S: Buf, lights: LightCollector, m: RingMetrics) {
  // Thánh thất Cao Đài Thừa Thiên Huế: saffron-yellow walls, rose-coral pilasters, sky-blue trim, twin bell towers + dome
  const saffron = hex('#f3da84');
  const roseTrim = hex('#dc7c6e');
  const skyBlue = hex('#5ba0d4');
  const cream = hex('#fbf5e4');
  const roofCol = hex('#b84f36');
  const gold = hex('#e8c358');
  const y0 = m.floorY;

  drawBasePlinth(S, m, 0.8, hex('#d4c7ad'), cream, KIND.FLAT);
  S.base = m.floorRise;
  S.kind = KIND.CIVIC;
  S.prism(m.ring, y0 + 0.8, y0 + 10.6, saffron, shade(roofCol, 0.85), { topKind: KIND.TILE });

  drawEdgeColonadeDetails(S, m, y0 + 0.8, y0 + 10.6, {
    bayWidth: 4.5,
    pilasterCol: roseTrim,
    shutterCol: skyBlue,
    trimCol: cream,
    awningCol: skyBlue,
    floors: 2,
    arcadeH: 4.6,
    floodLight: lights.gold,
  });

  // Main pitched sanctuary roof safely inside ring
  placeSafeWingHips(S, m, y0 + 10.6, 3.2, roofCol, cream, 0.3);

  // Twin square front bell towers (Nghênh Phong Đài) + central octagonal sanctuary dome (Bát Quái Đài)
  S.kind = KIND.PLAIN;
  const towerOffU = Math.min(m.box.w * 0.3, 11.5);
  for (const sgnV of [-1, 1]) {
    const [tx, tz] = localPt(m, -towerOffU, sgnV * Math.min(m.box.d * 0.28, 3.8));
    if (boxInsideRing(tx, tz, 4.4, 4.4, m.box.a, m.ring, 0.2)) {
      S.box(tx, tz, y0 + 10.4, y0 + 15.8, 3.8, 3.8, m.box.a, saffron, { top: cream });
      S.box(tx, tz, y0 + 13.0, y0 + 14.6, 3.92, 2.0, m.box.a, skyBlue);
      S.box(tx, tz, y0 + 13.0, y0 + 14.6, 2.0, 3.92, m.box.a, skyBlue);
      S.box(tx, tz, y0 + 15.8, y0 + 18.6, 3.4, 3.4, m.box.a, roseTrim, { taper: 0.14 });
      S.cyl(tx, tz, y0 + 18.6, y0 + 19.8, 0.16, 0.05, 6, gold);
      lights.gold.box(tx, tz, y0 + 13.2, y0 + 14.4, 1.4, 3.96, m.box.a, [1, 1, 1]);
    }
  }
  const [dx, dz] = localPt(m, m.box.w * 0.16, 0);
  if (boxInsideRing(dx, dz, 7.0, 7.0, m.box.a, m.ring, 0.25)) {
    S.cyl(dx, dz, y0 + 10.6, y0 + 14.4, 3.2, 3.2, 8, cream);
    S.cyl(dx, dz, y0 + 14.4, y0 + 16.8, 3.2, 1.1, 8, skyBlue);
    S.cyl(dx, dz, y0 + 16.8, y0 + 18.2, 0.25, 0.06, 8, gold);
    lights.gold.box(dx, dz, y0 + 13.6, y0 + 14.2, 5.2, 5.2, m.box.a, [1, 1, 1]);
  }
}

function buildArenaDome(S: Buf, lights: LightCollector, m: RingMetrics) {
  // Nhà thi đấu Trung Tâm Huế (101 x 81 m): travertine glazed concourse + cobalt-crimson accents + tortoise-shell silver space-frame vault
  const plinthCol = hex('#535b64');
  const wallCol = hex('#EAE4D7');
  const glass = hex('#426882');
  const cobalt = hex('#1d5da8');
  const crimson = hex('#c42e35');
  const vaultCol = hex('#8899AA');
  const silverRib = hex('#D0D7DE');
  const y0 = m.floorY;

  S.base = m.floorRise;
  S.kind = KIND.MODERN;
  S.prism(m.ring, m.baseY, y0 + 14.5, wallCol, shade(vaultCol, 0.9), { topKind: KIND.FLAT, parapet: 0.8 });

  S.kind = KIND.PLAIN;
  S.prism(m.ring, m.baseY, y0 + 4.4, plinthCol, plinthCol, { top: false });
  for (const edge of m.edges) {
    if (edge.len < 6) continue;
    const mid: [number, number] = [edge.mid[0] + edge.out[0] * 0.05, edge.mid[1] + edge.out[1] * 0.05];
    S.box(mid[0], mid[1], y0 + 4.8, y0 + 11.4, edge.len * 0.84, 0.08, edge.ang, glass);
    S.box(mid[0], mid[1], y0 + 11.6, y0 + 13.2, edge.len * 0.92, 0.1, edge.ang, cobalt);
    S.box(mid[0], mid[1], y0 + 13.3, y0 + 14.2, edge.len * 0.92, 0.1, edge.ang, crimson);
    const fins = Math.max(4, Math.round(edge.len / 5.5));
    for (let k = 0; k <= fins; k++) {
      const along = (edge.len * k) / fins;
      const fp: [number, number] = [edge.p[0] + edge.tan[0] * along + edge.out[0] * 0.06, edge.p[1] + edge.tan[1] * along + edge.out[1] * 0.06];
      S.box(fp[0], fp[1], y0 + 4.4, y0 + 14.5, 0.45, 0.14, edge.ang, silverRib);
    }
    lights.cool.box(mid[0], mid[1], y0 + 14.0, y0 + 14.4, edge.len * 0.82, 0.06, edge.ang, [1, 1, 1]);
  }

  // Sculpted stepped vault tiers strictly inside m.ring
  const tier1 = shrinkRing(m.ring, 0.88, m.cx, m.cz);
  const tier2 = shrinkRing(m.ring, 0.72, m.cx, m.cz);
  const tier3 = shrinkRing(m.ring, 0.52, m.cx, m.cz);
  S.prism(tier1, y0 + 14.5, y0 + 18.8, vaultCol, silverRib, { topKind: KIND.FLAT });
  S.prism(tier2, y0 + 18.8, y0 + 23.2, shade(vaultCol, 1.08), silverRib, { topKind: KIND.FLAT });
  S.prism(tier3, y0 + 23.2, y0 + 27.6, silverRib, hex('#eef3f7'), { topKind: KIND.FLAT, parapet: 0.4 });
  for (let u = -m.box.w * 0.36; u <= m.box.w * 0.36; u += 10) {
    const [rx, rz] = localPt(m, u, 0);
    if (boxInsideRing(rx, rz, 1.4, m.box.d * 0.65, m.box.a, tier1, 0.5)) {
      S.box(rx, rz, y0 + 18.8, y0 + 23.5, 1.1, m.box.d * 0.62, m.box.a, silverRib);
    }
  }
  lights.gold.box(m.cx, m.cz, y0 + 27.4, y0 + 27.8, m.box.w * 0.36, m.box.d * 0.24, m.box.a, [1, 1, 1]);
}

function buildThuanHoaCivic(S: Buf, lights: LightCollector, m: RingMetrics, h: number, variant = 0) {
  // UBND Quận Thuận Hóa / Trung tâm Hành chính công (Tố Hữu): grand cream-gold civic architecture + crimson flag portico
  const wall = variant === 0 ? hex('#efe0b6') : hex('#e9dfc8');
  const trim = hex('#f8f3e6');
  const glass = hex('#446b82');
  const roofCol = variant === 0 ? hex('#964733') : hex('#506072');
  const gold = hex('#dfc068');
  const y0 = m.floorY;
  const eaveH = Math.max(9.5, h - 4.2);

  drawBasePlinth(S, m, 0.85, hex('#bfb49c'), hex('#dfd6c2'), KIND.FLAT);
  S.base = m.floorRise;
  S.kind = KIND.COLONIAL;
  S.prism(m.ring, y0 + 0.85, y0 + eaveH, wall, shade(roofCol, 0.88), { topKind: KIND.TILE, parapet: 0.6 });

  drawEdgeColonadeDetails(S, m, y0 + 0.85, y0 + eaveH, {
    bayWidth: 5.0,
    pilasterCol: trim,
    shutterCol: glass,
    trimCol: trim,
    awningCol: variant === 0 ? hex('#a83232') : hex('#2c5d88'),
    floors: Math.max(3, Math.round(eaveH / 4.2)),
    arcadeH: 4.5,
    floodLight: lights.gold,
  });

  if (variant === 0) {
    // Stepped upper civic tower core & royal terracotta crown strictly inside m.ring
    const capRing = shrinkRing(m.ring, 0.72, m.cx, m.cz);
    S.kind = KIND.PLAIN;
    S.prism(capRing, y0 + eaveH, y0 + h - 2.6, wall, trim, { topKind: KIND.FLAT });
    if (boxInsideRing(m.cx, m.cz, 24, 16, m.box.a, capRing, 0.4)) {
      S.joined(() => {
        S.kind = KIND.TILE;
        S.hip(m.cx, m.cz, 22, 14, m.box.a, y0 + h - 2.6, 2.8, roofCol, {
          flare: 0.25, over: 0.5, fascia: 0.22, fasciaCol: gold, ridgeCol: gold, hips: true,
        });
      });
    }
    S.kind = KIND.PLAIN;
    S.cyl(m.cx, m.cz, y0 + h, y0 + h + 6.0, 0.12, 0.06, 6, hex('#dfe4ea'));
    S.box(m.cx + 0.75, m.cz, y0 + h + 4.4, y0 + h + 5.7, 1.5, 0.06, 0, hex('#d42428'));
  } else {
    placeSafeWingHips(S, m, y0 + eaveH, 3.6, roofCol, trim, 0.32);
  }
}

function buildPetrolStation(S: Buf, lights: LightCollector, m: RingMetrics) {
  // Cửa Hàng Xăng Dầu Số 1 (Petrolimex): crisp white station office + signature cobalt blue & bright orange canopy + fuel pumps
  const concrete = hex('#d2cdc4');
  const white = hex('#f4f6f9');
  const pBlue = hex('#0f4d9c');
  const pOrange = hex('#f26a1b');
  const darkTrim = hex('#343c44');
  const y0 = m.floorY;

  drawBasePlinth(S, m, 0.45, hex('#9a968e'), concrete, KIND.FLAT);

  // Back convenience/office shop strictly inside m.ring
  const [sx, sz] = localPt(m, -m.box.w * 0.26, 0);
  if (boxInsideRing(sx, sz, 11, Math.min(18, m.box.d * 0.65), m.box.a, m.ring, 0.35)) {
    const sw = 10.5, sd = Math.min(16, m.box.d * 0.62);
    S.kind = KIND.PLAIN;
    S.box(sx, sz, y0 + 0.45, y0 + 5.2, sw, sd, m.box.a, white, { top: hex('#c4c9cf'), topKind: KIND.FLAT });
    S.box(sx, sz, y0 + 4.3, y0 + 5.2, sw + 0.1, sd + 0.1, m.box.a, pBlue);
    S.box(sx, sz, y0 + 3.9, y0 + 4.3, sw + 0.1, sd + 0.1, m.box.a, pOrange);
    S.box(sx, sz, y0 + 0.7, y0 + 3.3, sw * 0.72, sd + 0.08, m.box.a, hex('#375a75'));
  }

  // Petrolimex canopy over forecourt (checked inside ring)
  const [cx, cz] = localPt(m, m.box.w * 0.12, 0);
  const cw = Math.min(26, m.box.w * 0.52);
  const cd = Math.min(20, m.box.d * 0.58);
  if (boxInsideRing(cx, cz, cw, cd, m.box.a, m.ring, 0.25)) {
    S.kind = KIND.PLAIN;
    // Steel canopy pillars + fuel pump islands
    for (const pu of [-cw * 0.28, cw * 0.28]) {
      for (const pv of [-cd * 0.26, cd * 0.26]) {
        const [px, pz] = localPt(m, m.box.w * 0.12 + pu, pv);
        S.box(px, pz, y0 + 0.45, y0 + 5.6, 0.55, 0.55, m.box.a, white);
      }
      // Pump island + twin orange/blue dispensers
      const [ix, iz] = localPt(m, m.box.w * 0.12 + pu, 0);
      S.box(ix, iz, y0 + 0.45, y0 + 0.75, 1.5, cd * 0.55, m.box.a, concrete);
      S.box(ix, iz, y0 + 0.75, y0 + 2.35, 0.85, 1.3, m.box.a, pOrange);
      S.box(ix, iz, y0 + 2.0, y0 + 2.45, 0.9, 1.35, m.box.a, pBlue);
    }
    // High colorful canopy slab
    S.box(cx, cz, y0 + 5.6, y0 + 6.9, cw, cd, m.box.a, pBlue, { top: white, topKind: KIND.FLAT });
    S.box(cx, cz, y0 + 5.6, y0 + 6.05, cw + 0.08, cd + 0.08, m.box.a, pOrange);
    S.box(cx, cz, y0 + 6.05, y0 + 6.18, cw + 0.08, cd + 0.08, m.box.a, darkTrim);
    lights.cool.box(cx, cz, y0 + 5.52, y0 + 5.6, cw * 0.82, cd * 0.82, m.box.a, [1, 1, 1]);
  }
}

function buildBookPavilion(S: Buf, lights: LightCollector, m: RingMetrics) {
  // Không Gian Sách và Văn Hóa Huế (23-25 Lê Lợi): warm Indochine cream, timber columns, terracotta roof & cozy café glow
  const cream = hex('#f3e5c2');
  const timber = hex('#5a3926');
  const glass = hex('#3d5e72');
  const roofCol = hex('#a44834');
  const awning = hex('#1f6356');
  const trim = hex('#f8f2e2');
  const y0 = m.floorY;

  drawBasePlinth(S, m, 0.55, hex('#b6a88e'), hex('#dfd4bc'), KIND.FLAT);
  S.base = m.floorRise;
  S.kind = KIND.COLONIAL;
  S.prism(m.ring, y0 + 0.55, y0 + 5.6, cream, shade(roofCol, 0.85), { topKind: KIND.TILE });

  drawEdgeColonadeDetails(S, m, y0 + 0.55, y0 + 5.6, {
    bayWidth: 3.6,
    pilasterCol: timber,
    shutterCol: glass,
    trimCol: trim,
    awningCol: awning,
    floors: 1,
    arcadeH: 4.8,
    floodLight: lights.warm,
  });

  placeSafeWingHips(S, m, y0 + 5.6, 2.5, roofCol, trim, 0.3);
}

function buildBrandCafe(S: Buf, lights: LightCollector, m: RingMetrics) {
  // Phuc Long Coffee & Tea flagship: warm cream limestone + signature dark forest-emerald brand fascia & wood louvers
  const limestone = hex('#eee4d0');
  const emerald = hex('#185e3a');
  const timber = hex('#7c5236');
  const glass = hex('#344e5c');
  const y0 = m.floorY;
  const h = 11.4;

  S.base = m.floorRise;
  S.kind = KIND.MODERN;
  S.prism(m.ring, m.baseY, y0 + h - 1.2, limestone, hex('#8d9196'), { topKind: KIND.FLAT, parapet: 0.7 });

  S.kind = KIND.PLAIN;
  for (const edge of m.edges) {
    if (edge.len < 4.5) continue;
    const mid: [number, number] = [edge.mid[0] + edge.out[0] * 0.04, edge.mid[1] + edge.out[1] * 0.04];
    S.box(mid[0], mid[1], y0 + 0.4, y0 + 4.4, edge.len * 0.84, 0.08, edge.ang, glass);
    S.box(mid[0], mid[1], y0 + 4.5, y0 + 5.7, edge.len * 0.96, 0.12, edge.ang, emerald);
    S.box(mid[0], mid[1], y0 + 6.0, y0 + 9.4, edge.len * 0.82, 0.08, edge.ang, glass);
    S.box(mid[0], mid[1], y0 + 9.5, y0 + h - 1.1, edge.len * 0.98, 0.12, edge.ang, emerald);
    const louvers = Math.max(3, Math.round(edge.len / 2.2));
    for (let k = 0; k <= louvers; k++) {
      const along = (edge.len * k) / louvers;
      const lp: [number, number] = [edge.p[0] + edge.tan[0] * along + edge.out[0] * 0.06, edge.p[1] + edge.tan[1] * along + edge.out[1] * 0.06];
      S.box(lp[0], lp[1], y0 + 5.8, y0 + 9.5, 0.22, 0.14, edge.ang, timber);
    }
    lights.warm.box(mid[0], mid[1], y0 + 4.7, y0 + 5.4, edge.len * 0.72, 0.06, edge.ang, [1, 1, 1]);
  }
  S.prism(shrinkRing(m.ring, 0.68, m.cx, m.cz), y0 + h - 1.2, y0 + h, timber, hex('#70767d'), { topKind: KIND.FLAT });
}

function buildAcbBank(S: Buf, lights: LightCollector, m: RingMetrics) {
  // Ngân hàng Á Châu (ACB): crisp white aluminum facade + signature cobalt-blue vertical fin & fascia band
  const white = hex('#f3f6fa');
  const acbBlue = hex('#1257a8');
  const glass = hex('#426b8c');
  const y0 = m.floorY;
  const h = 10.5;

  S.base = m.floorRise;
  S.kind = KIND.PLAIN;
  S.prism(m.ring, m.baseY, y0 + h, white, hex('#a2aab4'), { topKind: KIND.FLAT, parapet: 0.6 });

  for (const edge of m.edges) {
    if (edge.len < 4) continue;
    const mid: [number, number] = [edge.mid[0] + edge.out[0] * 0.04, edge.mid[1] + edge.out[1] * 0.04];
    S.box(mid[0], mid[1], y0 + 0.3, y0 + 3.6, edge.len * 0.78, 0.08, edge.ang, glass);
    S.box(mid[0], mid[1], y0 + 3.7, y0 + 4.9, edge.len * 0.96, 0.12, edge.ang, acbBlue);
    S.box(mid[0], mid[1], y0 + 5.2, y0 + 8.9, edge.len * 0.78, 0.08, edge.ang, glass);
    S.box(mid[0], mid[1], y0 + h - 0.8, y0 + h, edge.len * 0.98, 0.12, edge.ang, acbBlue);
    const sp: [number, number] = [edge.p[0] + edge.tan[0] * 0.8 + edge.out[0] * 0.06, edge.p[1] + edge.tan[1] * 0.8 + edge.out[1] * 0.06];
    S.box(sp[0], sp[1], y0 + 0.3, y0 + h, 0.85, 0.14, edge.ang, acbBlue);
    lights.cool.box(mid[0], mid[1], y0 + 3.9, y0 + 4.6, edge.len * 0.7, 0.05, edge.ang, [1, 1, 1]);
  }
}

function buildPagodaHall(S: Buf, lights: LightCollector, m: RingMetrics) {
  // Chùa Phú Hội: saffron stucco hall, vermilion timber columns, two-tiered glazed terracotta lotus roof
  const saffron = hex('#ecd07a');
  const vermilion = hex('#943126');
  const roofCol = hex('#b44f35');
  const gold = hex('#ecc85e');
  const trim = hex('#f6ecd0');
  const y0 = m.floorY;

  drawBasePlinth(S, m, 0.75, hex('#b9ad96'), trim, KIND.FLAT);
  S.base = m.floorRise;
  S.kind = KIND.CIVIC;
  S.prism(m.ring, y0 + 0.75, y0 + 7.6, saffron, shade(roofCol, 0.85), { topKind: KIND.TILE });

  drawEdgeColonadeDetails(S, m, y0 + 0.75, y0 + 7.6, {
    bayWidth: 4.0,
    pilasterCol: vermilion,
    shutterCol: hex('#5e2e24'),
    trimCol: trim,
    floors: 2,
    arcadeH: 3.6,
    floodLight: lights.gold,
  });

  S.joined(() => {
    S.kind = KIND.TILE;
    S.hip(m.cx, m.cz, m.box.w * 0.92, m.box.d * 0.92, m.box.a, y0 + 7.6, 2.5, roofCol, {
      flare: 0.38, over: 0.45, fascia: 0.24, fasciaCol: trim, ridgeCol: gold, hips: true,
    });
    S.hip(m.cx, m.cz, m.box.w * 0.56, m.box.d * 0.56, m.box.a, y0 + 10.1, 2.4, shade(roofCol, 1.06), {
      flare: 0.42, over: 0.45, fascia: 0.22, fasciaCol: trim, ridgeCol: gold, hips: true,
    });
  });
}

function buildHeritageMansion(S: Buf, lights: LightCollector, m: RingMetrics, h: number, variant = 0) {
  // Heritage imperial/garden buildings: Bảo tồn Di tích (0), Tuệ Tĩnh Đường (1), Phủ Tùng Thiện Vương (2), Miếu Long Thuyền (3)
  const walls = [hex('#f0dc98'), hex('#ebd488'), hex('#e5d2a4'), hex('#efd98c')];
  const roofs = [hex('#9c4432'), hex('#a84d35'), hex('#6e483c'), hex('#984836')];
  const shutters = [hex('#2c4b3d'), hex('#4e382c'), hex('#463226'), hex('#662b23')];
  const wall = walls[variant % walls.length];
  const roof = roofs[variant % roofs.length];
  const shutter = shutters[variant % shutters.length];
  const trim = hex('#f6efe0');
  const y0 = m.floorY;
  const eaveH = Math.max(2.6, h - (h < 7 ? 1.8 : 2.8));

  drawBasePlinth(S, m, 0.55, hex('#bfb39c'), trim, KIND.FLAT);
  S.base = m.floorRise;
  S.kind = h < 7 ? KIND.TIMBER : KIND.COLONIAL;
  S.prism(m.ring, y0 + 0.55, y0 + eaveH, wall, shade(roof, 0.85), { topKind: KIND.TILE });

  if (m.box.w >= 8 && m.box.d >= 6) {
    drawEdgeColonadeDetails(S, m, y0 + 0.55, y0 + eaveH, {
      bayWidth: 3.8,
      pilasterCol: variant >= 2 ? hex('#5c3928') : trim,
      shutterCol: shutter,
      trimCol: trim,
      floors: Math.max(1, Math.round((eaveH - 0.5) / 3.8)),
      arcadeH: Math.min(3.5, eaveH - 0.6),
      floodLight: lights.warm,
    });
  }
  placeSafeWingHips(S, m, y0 + eaveH, h - eaveH, roof, trim, 0.3);
}

function buildHueShophouse(S: Buf, lights: LightCollector, m: RingMetrics, h: number, variant = 0) {
  // Colorful Phố Tây / Đập Đá restaurant & shophouse facades with bright awnings & shuttered windows
  const walls = [hex('#eab38f'), hex('#8ec6d2'), hex('#f0da8e')];
  const awnings = [hex('#b8342e'), hex('#1d6d7a'), hex('#2a7c4d')];
  const roofs = [hex('#9e4834'), hex('#4d5e6d'), hex('#924938')];
  const wall = walls[variant % walls.length];
  const awning = awnings[variant % awnings.length];
  const roof = roofs[variant % roofs.length];
  const trim = hex('#f8f3e6');
  const y0 = m.floorY;
  const eaveH = Math.max(3.2, h - 2.0);

  S.base = m.floorRise;
  S.kind = KIND.COLONIAL;
  S.prism(m.ring, m.baseY, y0 + eaveH, wall, shade(roof, 0.86), { topKind: KIND.TILE });

  drawEdgeColonadeDetails(S, m, y0, y0 + eaveH, {
    bayWidth: 3.8,
    pilasterCol: trim,
    shutterCol: hex('#2d4d42'),
    trimCol: trim,
    awningCol: awning,
    floors: Math.max(1, Math.round(eaveH / 3.5)),
    arcadeH: Math.min(3.6, eaveH - 0.5),
    floodLight: lights.warm,
  });
  placeSafeWingHips(S, m, y0 + eaveH, 2.0, roof, trim, 0.25);
}

function buildSchoolColonial(S: Buf, lights: LightCollector, m: RingMetrics, h: number, variant = 0) {
  // Trường THPT Hai Bà Trưng (vàng đất ấm #E6C27A, cửa xanh rêu #344E41, ngói nâu đỏ #8B3A2B) + ĐH Sư phạm / Nguyễn Chí Diểu / ĐH Huế / Nguyễn Trường Tộ
  const walls = [hex('#E6C27A'), hex('#E8CA8A'), hex('#E5C687'), hex('#efd6b8')];
  const roofs = [hex('#8B3A2B'), hex('#8B3A2B'), hex('#943B2E'), hex('#8e4434')];
  const shutters = [hex('#344E41'), hex('#344E41'), hex('#2D4A3E'), hex('#2b4a3c')];
  const awnings = [hex('#344E41'), hex('#344E41'), hex('#265b82'), hex('#7c3832')];
  const wall = walls[variant % walls.length];
  const roof = roofs[variant % roofs.length];
  const shutter = shutters[variant % shutters.length];
  const awning = awnings[variant % awnings.length];
  const trim = hex('#F4F1DE');
  const y0 = m.floorY;
  const eaveH = Math.max(6.5, h - 3.0);

  drawBasePlinth(S, m, 0.65, hex('#bfb39f'), hex('#dfd6c5'), KIND.FLAT);
  S.base = m.floorRise;
  S.kind = KIND.COLONIAL;
  S.prism(m.ring, y0 + 0.65, y0 + eaveH, wall, shade(roof, 0.85), { topKind: KIND.TILE });

  drawEdgeColonadeDetails(S, m, y0 + 0.65, y0 + eaveH, {
    bayWidth: 4.2,
    pilasterCol: trim,
    shutterCol: shutter,
    trimCol: trim,
    awningCol: variant === 0 || variant === 3 ? awning : null,
    floors: Math.max(2, Math.round((eaveH - 0.6) / 3.8)),
    arcadeH: 3.6,
    floodLight: lights.warm,
  });

  placeSafeWingHips(S, m, y0 + eaveH, 3.0, roof, trim, 0.28);

  // Signature central clock gable pediment on Hai Bà Trưng Nhà hiệu bộ / ĐH Huế 03 Lê Lợi
  if ((variant === 0 || variant === 3) && boxInsideRing(m.cx, m.cz, 7.5, 5.5, m.box.a, m.ring, 0.3)) {
    S.kind = KIND.PLAIN;
    S.box(m.cx, m.cz, y0 + eaveH, y0 + eaveH + 2.8, 6.2, 4.4, m.box.a, trim);
    S.box(m.cx, m.cz, y0 + eaveH + 0.7, y0 + eaveH + 2.1, 1.5, 4.5, m.box.a, hex('#243846'));
    lights.gold.box(m.cx, m.cz, y0 + eaveH + 0.85, y0 + eaveH + 1.95, 1.2, 4.54, m.box.a, [1, 1, 1]);
  }
}

function buildSchoolShed(S: Buf, m: RingMetrics) {
  // Open bicycle/motorbike shelters at Hai Bà Trưng: concrete slab + steel columns + blue corrugated pitched roof
  const slab = hex('#c9c3b6');
  const steel = hex('#5c6670');
  const roofBlue = hex('#3c729c');
  const trim = hex('#e4e8ec');
  const y0 = m.floorY;

  S.base = m.floorRise;
  S.kind = KIND.PLAIN;
  S.prism(m.ring, m.baseY, y0 + 0.35, hex('#9a968c'), slab, { topKind: KIND.FLAT });

  const spanU = m.box.w * 0.42;
  const cols = Math.max(3, Math.round(m.box.w / 8));
  for (let i = 0; i <= cols; i++) {
    const u = -spanU + (2 * spanU * i) / cols;
    for (const v of [-m.box.d * 0.34, m.box.d * 0.34]) {
      const [px, pz] = localPt(m, u, v);
      if (boxInsideRing(px, pz, 0.6, 0.6, m.box.a, m.ring, 0.1)) {
        S.box(px, pz, y0 + 0.35, y0 + 3.4, 0.32, 0.32, m.box.a, steel);
      }
    }
  }
  S.joined(() => {
    S.kind = KIND.TILE;
    S.hip(m.cx, m.cz, m.box.w * 0.94, m.box.d * 0.9, m.box.a, y0 + 3.4, 1.6, roofBlue, {
      flare: 0, over: 0.2, fascia: 0.18, fasciaCol: trim, hips: true,
    });
  });
}

function buildModernCampusBlock(S: Buf, lights: LightCollector, m: RingMetrics, h: number, variant = 0) {
  // Distinct colorful modern university / ministry / sports hall wings (ĐH Y Dược, Sở Công thương, Nhà thi đấu HBT, ĐH Huế)
  const palettes = [
    { wall: hex('#eee6d4'), accent: hex('#1e6b8a'), glass: hex('#426b82'), trim: hex('#f7f4ec') }, // teal civic
    { wall: hex('#f0e2c8'), accent: hex('#b44835'), glass: hex('#48687d'), trim: hex('#f7f2e6') }, // terracotta sports hall
    { wall: hex('#f2f4f7'), accent: hex('#16688c'), glass: hex('#44728a'), trim: hex('#dfe5ec') }, // ĐH Y Dược white/azure
    { wall: hex('#efe1be'), accent: hex('#8a4b38'), glass: hex('#49687c'), trim: hex('#f6efe0') }, // heritage gold-brick
  ];
  const p = palettes[variant % palettes.length];
  const y0 = m.floorY;

  S.base = m.floorRise;
  S.kind = KIND.MODERN;
  S.prism(m.ring, m.baseY, y0 + h, p.wall, shade(p.wall, 0.85), { topKind: KIND.FLAT, parapet: 0.65 });

  S.kind = KIND.PLAIN;
  const floorStep = h < 8 ? 3.2 : 3.7;
  for (const edge of m.edges) {
    if (edge.len < 4.5) continue;
    const mid: [number, number] = [edge.mid[0] + edge.out[0] * 0.04, edge.mid[1] + edge.out[1] * 0.04];
    for (let y = y0 + 0.8; y < y0 + h - 1.6; y += floorStep) {
      S.box(mid[0], mid[1], y + 0.4, y + Math.min(2.3, floorStep - 0.9), edge.len * 0.84, 0.06, edge.ang, p.glass);
      S.box(mid[0], mid[1], y - 0.12, y + 0.12, edge.len * 0.96, 0.1, edge.ang, p.trim);
    }
    S.box(mid[0], mid[1], y0 + h - 1.1, y0 + h - 0.15, edge.len * 0.98, 0.12, edge.ang, p.accent);
    const fins = Math.max(2, Math.round(edge.len / 4.2));
    for (let k = 0; k <= fins; k++) {
      const along = (edge.len * k) / fins;
      const fp: [number, number] = [edge.p[0] + edge.tan[0] * along + edge.out[0] * 0.05, edge.p[1] + edge.tan[1] * along + edge.out[1] * 0.05];
      S.box(fp[0], fp[1], y0 + 0.4, y0 + h - 0.15, 0.34, 0.1, edge.ang, p.trim);
    }
    if (edge.len > 10) {
      lights.warm.box(mid[0], mid[1], y0 + h - 0.9, y0 + h - 0.35, edge.len * 0.72, 0.05, edge.ang, [1, 1, 1]);
    }
  }
  if (h >= 14) {
    const pentRing = shrinkRing(m.ring, 0.56, m.cx, m.cz);
    S.prism(pentRing, y0 + h, y0 + h + 2.2, p.accent, hex('#8f959c'), { topKind: KIND.FLAT });
  }
}

function buildStadiumStand(S: Buf, lights: LightCollector, m: RingMetrics, h: number, variant = 0) {
  // Sân vận động Tự Do concrete tiered grandstands + perimeter arches + red/blue stadium banners
  const concrete = hex('#C8CCD0');
  const deckGrey = hex('#9EA5AC');
  const trim = hex('#F4F6F8');
  const crimsonSeat = hex('#B83232');
  const blueSeat = hex('#245694');
  const y0 = m.floorY;

  S.base = m.floorRise;
  S.kind = KIND.PLAIN;
  S.prism(m.ring, m.baseY, y0 + h, concrete, deckGrey, { topKind: KIND.FLAT, parapet: 0.45 });

  // Perimeter structural buttress ribs & colored stadium banners
  for (const edge of m.edges) {
    if (edge.len < 4) continue;
    const bays = Math.max(2, Math.round(edge.len / 6.0));
    const bw = edge.len / bays;
    for (let k = 0; k <= bays; k++) {
      const along = k * bw;
      const px = edge.p[0] + edge.tan[0] * along + edge.out[0] * 0.08;
      const pz = edge.p[1] + edge.tan[1] * along + edge.out[1] * 0.08;
      S.box(px, pz, y0, y0 + h, 0.52, 0.16, edge.ang, trim);
    }
    const mid: [number, number] = [edge.mid[0] + edge.out[0] * 0.06, edge.mid[1] + edge.out[1] * 0.06];
    S.box(mid[0], mid[1], y0 + h - 1.1, y0 + h - 0.15, edge.len * 0.94, 0.12, edge.ang, variant === 1 ? crimsonSeat : blueSeat);
    if (edge.len > 16) {
      lights.cool.box(mid[0], mid[1], y0 + h - 0.85, y0 + h - 0.4, edge.len * 0.82, 0.06, edge.ang, [1, 1, 1]);
    }
  }

  // Khán đài A curved white-silver tubular steel canopy arching over the pitch side
  if (variant === 1) {
    const steelWhite = hex('#ECEFF1');
    const pylonGrey = hex('#C8D0D8');
    const roofBaseY = y0 + h;
    const canopySpan = Math.min(96, m.box.w * 0.92);
    const canopyDepth = Math.min(19.5, m.box.d * 0.92);
    const pitchDir = (931.4 - m.cx) * m.vx + (178.6 - m.cz) * m.vz >= 0 ? 1 : -1;

    for (let u = -canopySpan * 0.45; u <= canopySpan * 0.45 + 0.1; u += canopySpan * 0.15) {
      const [colX, colZ] = localPt(m, u, -pitchDir * canopyDepth * 0.22);
      S.box(colX, colZ, roofBaseY - 0.5, roofBaseY + 2.2, 0.65, 0.65, m.box.a, pylonGrey);
      const rearPt = localPt(m, u, -pitchDir * canopyDepth * 0.35);
      const frontPt = localPt(m, u, pitchDir * canopyDepth * 0.48);
      S.beam([rearPt[0], roofBaseY + 1.8, rearPt[1]], [frontPt[0], roofBaseY + 6.2, frontPt[1]], 0.32, 0.45, pylonGrey);
    }
    const chordSteps = 4;
    for (let s = 0; s < chordSteps; s++) {
      const f = (s + 0.5) / chordSteps;
      const vOff = pitchDir * (-canopyDepth * 0.35 + f * (canopyDepth * 0.88));
      const lift = Math.sin(f * Math.PI * 0.62) * 4.8 + 1.6;
      const [px, pz] = localPt(m, 0, vOff);
      S.box(px, pz, roofBaseY + lift, roofBaseY + lift + 0.45, canopySpan, canopyDepth * 0.24, m.box.a, steelWhite, {
        top: steelWhite,
        bottom: true,
      });
    }
    const [litX, litZ] = localPt(m, 0, pitchDir * canopyDepth * 0.34);
    lights.cool.box(litX, litZ, roofBaseY + 5.2, roofBaseY + 5.55, canopySpan * 0.86, 0.5, m.box.a, [1, 1, 1]);
  }
}

function buildAvdCivic(S: Buf, lights: LightCollector, m: RingMetrics, h: number, variant = 0) {
  // Trung tâm Hành chính công TP. Huế (An Vân Dương): granite podium #B8BDC2 + porcelain white #F8F9FA + azure glazing #3A6B88
  const granite = hex('#B8BDC2');
  const porcelain = hex('#F8F9FA');
  const glass = hex('#3A6B88');
  const trim = hex('#DCE2E8');
  const y0 = m.floorY;
  const podiumH = 4.6;

  S.base = m.floorRise;
  S.kind = KIND.PLAIN;
  S.prism(m.ring, m.baseY, y0 + podiumH, granite, porcelain, { topKind: KIND.FLAT });
  S.prism(m.ring, y0 + podiumH, y0 + h, porcelain, hex('#b0b8c0'), { topKind: KIND.FLAT, parapet: 0.7 });

  for (const edge of m.edges) {
    if (edge.len < 4.5) continue;
    const mid: [number, number] = [edge.mid[0] + edge.out[0] * 0.06, edge.mid[1] + edge.out[1] * 0.06];
    for (let y = y0 + podiumH + 0.6; y < y0 + h - 1.8; y += 3.6) {
      S.box(mid[0], mid[1], y + 0.35, y + 2.55, edge.len * 0.86, 0.08, edge.ang, glass);
      S.box(mid[0], mid[1], y - 0.15, y + 0.15, edge.len * 0.96, 0.22, edge.ang, porcelain);
    }
    const fins = Math.max(2, Math.round(edge.len / 4.5));
    for (let k = 0; k <= fins; k++) {
      const along = (edge.len * k) / fins;
      const fp: [number, number] = [edge.p[0] + edge.tan[0] * along + edge.out[0] * 0.08, edge.p[1] + edge.tan[1] * along + edge.out[1] * 0.08];
      S.box(fp[0], fp[1], y0 + podiumH, y0 + h, 0.32, 0.14, edge.ang, trim);
    }
    if (edge.len > 14) {
      lights.cool.box(mid[0], mid[1], y0 + h - 0.9, y0 + h - 0.45, edge.len * 0.82, 0.06, edge.ang, [1, 1, 1]);
    }
  }

  // Ceremonial roof lantern & flagpole on main H-wing center when inside ring
  if (variant === 0 && boxInsideRing(m.cx, m.cz, 12, 12, m.box.a, m.ring, 0.3)) {
    S.box(m.cx, m.cz, y0 + h, y0 + h + 2.8, 11.5, 11.5, m.box.a, glass, { top: porcelain });
    S.cyl(m.cx, m.cz, y0 + h + 2.8, y0 + h + 9.2, 0.12, 0.06, 6, trim);
    S.box(m.cx + 0.75, m.cz, y0 + h + 7.6, y0 + h + 8.9, 1.5, 0.06, 0, hex('#d42428'));
  }
}

function buildMusicAcademy(S: Buf, lights: LightCollector, m: RingMetrics, h: number, variant = 0) {
  // Học viện Âm nhạc Huế (01 Lê Lợi): ivory stucco #F2EFE9 + warm acoustic wood fins #6F4E37 + slate grey Huế roof #4A4E54
  const ivory = hex('#F2EFE9');
  const wood = hex('#6F4E37');
  const slate = hex('#4A4E54');
  const glass = hex('#3b5568');
  const trim = hex('#FAF8F2');
  const gold = hex('#DFB856');
  const y0 = m.floorY;
  const eaveH = Math.max(8.5, h - 3.6);

  drawBasePlinth(S, m, 0.75, hex('#bdb5a6'), hex('#e2dcd0'), KIND.FLAT);
  S.base = m.floorRise;
  S.kind = KIND.COLONIAL;
  S.prism(m.ring, y0 + 0.75, y0 + eaveH, ivory, shade(slate, 0.88), { topKind: KIND.TILE, parapet: 0.55 });

  S.kind = KIND.PLAIN;
  for (const edge of m.edges) {
    if (edge.len < 4) continue;
    const bays = Math.max(2, Math.round(edge.len / 2.8));
    const bw = edge.len / bays;
    for (let k = 0; k <= bays; k++) {
      const along = k * bw;
      const fp: [number, number] = [edge.p[0] + edge.tan[0] * along + edge.out[0] * 0.08, edge.p[1] + edge.tan[1] * along + edge.out[1] * 0.08];
      S.box(fp[0], fp[1], y0 + 3.6, y0 + eaveH, 0.22, 0.24, edge.ang, wood);
    }
    const mid: [number, number] = [edge.mid[0] + edge.out[0] * 0.04, edge.mid[1] + edge.out[1] * 0.04];
    S.box(mid[0], mid[1], y0 + 4.2, y0 + eaveH - 0.8, edge.len * 0.84, 0.08, edge.ang, glass);
    S.box(mid[0], mid[1], y0 + eaveH - 0.3, y0 + eaveH + 0.1, edge.len * 0.98, 0.14, edge.ang, trim);
    if (edge.len > 10) {
      lights.gold.box(mid[0], mid[1], y0 + eaveH - 0.5, y0 + eaveH - 0.15, edge.len * 0.78, 0.06, edge.ang, [1, 1, 1]);
    }
  }

  if (variant === 0) {
    // Concert Hall rotunda stepped cylindrical drum & slate-grey dome
    const rad = Math.min(m.box.w, m.box.d) * 0.42;
    S.cyl(m.cx, m.cz, y0 + eaveH, y0 + eaveH + 2.2, rad * 0.92, rad * 0.84, 16, ivory);
    S.cyl(m.cx, m.cz, y0 + eaveH + 2.2, y0 + h + 1.8, rad * 0.86, rad * 0.22, 16, slate);
    S.cyl(m.cx, m.cz, y0 + h + 1.8, y0 + h + 3.2, 0.35, 0.08, 8, gold);
  } else {
    placeSafeWingHips(S, m, y0 + eaveH, 3.2, slate, trim, 0.3);
  }
}

function buildTuHieuHall(S: Buf, lights: LightCollector, m: RingMetrics, h: number) {
  // Chùa Từ Hiếu monastic halls: weathered mossy stone #78756E & dark terracotta tile #5C4B3B
  const mossy = hex('#78756E');
  const wall = hex('#888276');
  const darkTile = hex('#5C4B3B');
  const trim = hex('#ABA494');
  const wood = hex('#4B3728');
  const y0 = m.floorY;
  const eaveH = Math.max(3.2, h - 2.6);

  drawBasePlinth(S, m, 0.55, mossy, trim, KIND.FLAT);
  S.base = m.floorRise;
  S.kind = KIND.TIMBER;
  S.prism(m.ring, y0 + 0.55, y0 + eaveH, wall, shade(darkTile, 0.85), { topKind: KIND.TILE });

  drawEdgeColonadeDetails(S, m, y0 + 0.55, y0 + eaveH, {
    bayWidth: 3.6,
    pilasterCol: wood,
    shutterCol: wood,
    trimCol: trim,
    floors: 1,
    arcadeH: Math.max(2.6, eaveH - 0.6),
    floodLight: lights.warm,
  });

  placeSafeWingHips(S, m, y0 + eaveH, 2.5, darkTile, trim, 0.3);
}

// ---------------- Tower variant palettes (8 vibrant Huế commercial/hotel styles) ----------------
const TOWER_PALETTES = [
  { podiumCol: hex('#d8cbb2'), glassCol: hex('#486a84'), pierCol: hex('#eee6d6'), mullionCol: hex('#aebbc7'), crownCol: hex('#2b323b'), accentCol: hex('#c99438'), glowColor: 'gold' as const },
  { podiumCol: hex('#c8c1b4'), glassCol: hex('#3f6e78'), pierCol: hex('#e2e6ea'), mullionCol: hex('#93a4ad'), crownCol: hex('#293840'), accentCol: hex('#1e7868'), glowColor: 'cool' as const },
  { podiumCol: hex('#dfc7a4'), glassCol: hex('#566c75'), pierCol: hex('#f2e8d4'), mullionCol: hex('#baa37c'), crownCol: hex('#4c392e'), accentCol: hex('#b84d35'), glowColor: 'warm' as const },
  { podiumCol: hex('#c4ccd4'), glassCol: hex('#3d5d82'), pierCol: hex('#e5eaf0'), mullionCol: hex('#9db0c2'), crownCol: hex('#222c38'), accentCol: hex('#185aa8'), glowColor: 'gold' as const },
  { podiumCol: hex('#e5d5b6'), glassCol: hex('#437074'), pierCol: hex('#f4ede0'), mullionCol: hex('#c8b48c'), crownCol: hex('#38464c'), accentCol: hex('#d4862e'), glowColor: 'warm' as const },
  { podiumCol: hex('#d6dce2'), glassCol: hex('#446484'), pierCol: hex('#f1f4f8'), mullionCol: hex('#a6b4c2'), crownCol: hex('#2b3848'), accentCol: hex('#b8343c'), glowColor: 'cool' as const },
  { podiumCol: hex('#d9ccb4'), glassCol: hex('#48726a'), pierCol: hex('#ede5d2'), mullionCol: hex('#a8b6ac'), crownCol: hex('#2e3d3a'), accentCol: hex('#2e845a'), glowColor: 'gold' as const },
  { podiumCol: hex('#e4cbb8'), glassCol: hex('#4e647a'), pierCol: hex('#f4e8dc'), mullionCol: hex('#c4a48e'), crownCol: hex('#48342e'), accentCol: hex('#c45e3c'), glowColor: 'warm' as const },
];

function buildOneCentral(S: Buf, lights: LightCollector, spec: CentralSpec, rawRing: number[][]) {
  const m = ringMetrics(rawRing);
  if (m.area < 20) return;

  const startVert = S.n;
  switch (spec.kind) {
    case 'morin': buildSaigonMorin(S, lights, m); break;
    case 'imperial': buildImperialHotel(S, lights, m); break;
    case 'indochine_palace': buildIndochinePalace(S, lights, m); break;
    case 'la_residence': buildLaResidence(S, lights, m); break;
    case 'silk_path': buildSilkPath(S, lights, m); break;
    case 'truong_tien_plaza': buildTruongTienPlaza(S, lights, m); break;
    case 'post_office': buildPostOffice(S, lights, m); break;
    case 'learning_center': buildLearningCenter(S, lights, m); break;
    case 'city_hall': buildCityHall(S, lights, m); break;
    case 'cultural_hall': buildCulturalHall(S, lights, m); break;
    case 'muong_thanh': buildMuongThanh(S, lights, m); break;
    case 'century_riverside': buildCenturyRiverside(S, lights, m); break;
    case 'huong_giang': buildHuongGiang(S, lights, m); break;
    case 'senna': buildSenna(S, lights, m); break;
    case 'midtown':
      drawCentralGlassTower(S, lights, m, 52.2, {
        ...TOWER_PALETTES[1],
        podiumH: 9.0,
        glowColor: 'cool',
      });
      break;
    case 'alba':
      drawCentralGlassTower(S, lights, m, 37.0, {
        ...TOWER_PALETTES[2],
        podiumH: 7.5,
        glowColor: 'warm',
      });
      break;
    case 'hospital_modern':
      buildHospitalModern(S, lights, m, spec.h || 26, spec.variant || 0);
      break;
    case 'hospital_colonial':
      buildHospitalColonial(S, lights, m, spec.h || 12);
      break;
    case 'song_platform': buildSongPlatform(S, lights, m); break;
    case 'thanh_uy':
      buildCivicColonialComplex(S, lights, m, hex('#ede0be'), hex('#924834'), 15.2, 19.0, 4);
      break;
    case 'city_library': buildCityLibrary(S, lights, m); break;
    case 'univ_intl':
      buildCivicColonialComplex(S, lights, m, hex('#ebd7a4'), hex('#944b36'), 11.2, 14.8, 3);
      break;
    case 'huecit':
      drawCentralGlassTower(S, lights, m, 18.2, {
        ...TOWER_PALETTES[3],
        podiumH: 5.5,
        beacon: false,
        glowColor: 'cool',
      });
      break;
    case 'youth_center':
      buildCivicColonialComplex(S, lights, m, hex('#f0e5c8'), hex('#964b35'), 9.0, 12.0, 2);
      break;
    case 'univ_modern':
      buildCivicColonialComplex(S, lights, m, hex('#E5C687'), hex('#943B2E'), (spec.h || 20) - 3.6, spec.h || 20, Math.max(3, Math.round(((spec.h || 20) - 4) / 3.8)));
      break;
    case 'pastoral_center':
      buildCivicColonialComplex(S, lights, m, hex('#efe7d4'), hex('#7d4938'), 19.8, 24.0, 5);
      break;
    case 'francis_xavier': buildFrancisXavierChurch(S, lights, m); break;
    case 'lieu_quan': buildLieuQuan(S, lights, m); break;
    case 'caodai_temple': buildCaodaiTemple(S, lights, m); break;
    case 'arena_dome': buildArenaDome(S, lights, m); break;
    case 'thuanhoa_civic': buildThuanHoaCivic(S, lights, m, spec.h || 20, spec.variant || 0); break;
    case 'petrol_station': buildPetrolStation(S, lights, m); break;
    case 'book_pavilion': buildBookPavilion(S, lights, m); break;
    case 'brand_cafe': buildBrandCafe(S, lights, m); break;
    case 'acb_bank': buildAcbBank(S, lights, m); break;
    case 'pagoda_hall': buildPagodaHall(S, lights, m); break;
    case 'heritage_mansion': buildHeritageMansion(S, lights, m, spec.h || 12, spec.variant || 0); break;
    case 'hue_shophouse': buildHueShophouse(S, lights, m, spec.h || 11, spec.variant || 0); break;
    case 'school_colonial': buildSchoolColonial(S, lights, m, spec.h || 13, spec.variant || 0); break;
    case 'school_shed': buildSchoolShed(S, m); break;
    case 'modern_campus': buildModernCampusBlock(S, lights, m, spec.h || 18, spec.variant || 0); break;
    case 'stadium_stand': buildStadiumStand(S, lights, m, spec.h || 10, spec.variant || 0); break;
    case 'avd_civic': buildAvdCivic(S, lights, m, spec.h || 24, spec.variant || 0); break;
    case 'music_academy': buildMusicAcademy(S, lights, m, spec.h || 16, spec.variant || 0); break;
    case 'tu_hieu_hall': buildTuHieuHall(S, lights, m, spec.h || 7.5); break;
    case 'glass_tower': {
      const pal = TOWER_PALETTES[(spec.variant || 0) % TOWER_PALETTES.length];
      drawCentralGlassTower(S, lights, m, spec.h || 42, {
        ...pal,
        royalCrown: (spec.h || 42) >= 58,
      });
      break;
    }
  }

  // Flag landmark faces with warm evening floodlighting for riverside & prime central hotels/civic halls
  if (
    spec.kind === 'morin' ||
    spec.kind === 'imperial' ||
    spec.kind === 'indochine_palace' ||
    spec.kind === 'la_residence' ||
    spec.kind === 'silk_path' ||
    spec.kind === 'truong_tien_plaza' ||
    spec.kind === 'city_hall' ||
    spec.kind === 'cultural_hall' ||
    spec.kind === 'muong_thanh' ||
    spec.kind === 'century_riverside' ||
    spec.kind === 'huong_giang' ||
    spec.kind === 'caodai_temple' ||
    spec.kind === 'arena_dome' ||
    spec.kind === 'thuanhoa_civic' ||
    spec.kind === 'book_pavilion' ||
    spec.kind === 'pagoda_hall' ||
    spec.kind === 'stadium_stand' ||
    spec.kind === 'avd_civic' ||
    spec.kind === 'music_academy'
  ) {
    for (let v = startVert; v < S.n; v++) S.knd[v] |= KIND_FLOOD;
  }
}

export function buildCentralBuildings(data: any, S: Buf, group: THREE.Group) {
  const lights = createLightCollector();
  const seen = new Set<string>();

  for (const rec of data.bld || []) {
    if (rec[2] === 2) continue; // never touch Citadel imperial buildings
    const ring = unflat(rec[0]);
    if (placeOwns(ring)) continue;
    const spec = matchCentralSpec(ring);
    if (!spec || seen.has(spec.id)) continue;
    seen.add(spec.id);
    const n0 = S.n;
    try {
      buildOneCentral(S, lights, spec, ring);
    } catch (err) {
      S.n = n0;
      console.warn(`central building ${spec.id} skipped:`, err);
    }
    S.kind = KIND.PLAIN;
    S.base = 0;
    S.mark = 0;
  }

  // BVTW Huế elevated glazed medical skybridges linking modern treatment towers
  {
    const frameWhite = hex('#F8F9FA');
    const medGlass = hex('#2A6F97');
    const bridges: { a: [number, number]; b: [number, number]; yOff: number }[] = [
      { a: [-126.3, 658.1], b: [-82.6, 716.2], yOff: 12.4 },
      { a: [-82.6, 716.2], b: [-112.0, 774.4], yOff: 11.2 },
      { a: [-112.0, 774.4], b: [-192.6, 818.2], yOff: 10.6 },
    ];
    for (const br of bridges) {
      const dx = br.b[0] - br.a[0], dz = br.b[1] - br.a[1];
      const span = Math.hypot(dx, dz);
      const mx = (br.a[0] + br.b[0]) * 0.5;
      const mz = (br.a[1] + br.b[1]) * 0.5;
      const ang = Math.atan2(dz, dx);
      const baseY = groundHeightAt(mx, mz);
      const yBot = baseY + br.yOff;
      const yTop = yBot + 3.2;

      S.base = baseY - LAND_Y;
      S.kind = KIND.PLAIN;
      S.box(mx, mz, yBot, yBot + 0.45, span * 0.68, 3.8, ang, frameWhite);
      S.box(mx, mz, yTop - 0.45, yTop, span * 0.68, 3.9, ang, frameWhite);
      S.box(mx, mz, yBot + 0.45, yTop - 0.45, span * 0.66, 3.5, ang, medGlass);
      lights.cool.box(mx, mz, yBot + 0.7, yTop - 0.7, span * 0.62, 3.54, ang, [1, 1, 1]);
    }
    S.kind = KIND.PLAIN;
    S.base = 0;
  }

  const lightLayers: [Buf, number, number][] = [
    [lights.warm, 0xffd9a0, 0.95],
    [lights.gold, 0xffc466, 1.45],
    [lights.cool, 0xbfe2ff, 1.2],
    [lights.red, 0xff2b38, 2.0],
  ];
  for (const [buf, col, boost] of lightLayers) {
    if (!buf.n) continue;
    const mesh = new THREE.Mesh(buf.geometry(), lightMaterial(col, boost));
    mesh.renderOrder = 19;
    mesh.userData.landmark = 'central';
    group.add(mesh);
  }
}
