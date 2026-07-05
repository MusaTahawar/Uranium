import React, { memo, useCallback, useEffect, useMemo, useState } from "react";
import type { ComponentProps } from "react";
import {
  FlatList,
  Image,
  ImageSourcePropType,
  Modal,
  Platform,
  SafeAreaView,
  ScrollView,
  StatusBar as NativeStatusBar,
  StyleSheet,
  Text as NativeText,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { Asset } from "expo-asset";
import { useFonts } from "expo-font";
import { CameraView, useCameraPermissions } from "expo-camera";
import type { BarcodeScanningResult, BarcodeType } from "expo-camera";
import { Pedometer } from "expo-sensors";
import { Ionicons } from "@expo/vector-icons";

type IconName = ComponentProps<typeof Ionicons>["name"];
type TabKey = "workout" | "plans" | "progress" | "nutrition" | "train";
type PlanId = "push" | "hypertrophy" | "engine";
type MealType = "Breakfast" | "Lunch" | "Dinner" | "Snack";
type StepStatus = "Checking" | "Live" | "Permission needed" | "Unavailable";
type SubstitutionFilter = "Same muscle" | "Same difficulty" | "Same equipment" | "Home alternative";

type BodyPart = "Upper" | "Lower" | "Legs" | "Core" | "Cardio";

type Exercise = {
  id: string;
  name: string;
  tag: string;
  group: BodyPart;
  primary: string;
  secondary: string;
  cue: string;
  image: ImageSourcePropType;
  prescription: string;
  requiresMachine?: boolean;
  noEquipment?: boolean;
};

type WorkoutSet = {
  id: number;
  reps: number;
  weight: number;
  rpe: number | null;
  done: boolean;
};

type TrainingPlan = {
  id: PlanId;
  name: string;
  phase: string;
  days: string;
  progress: number;
  emphasis: string;
  accent: string;
};

type ClassSession = {
  id: string;
  name: string;
  coach: string;
  time: string;
  capacity: number;
  booked: boolean;
  icon: IconName;
};

type MealEntry = {
  id: number;
  meal: MealType;
  title: string;
  calories: number;
  protein: number;
  barcode?: string;
  source?: "manual" | "scanner";
};

type FoodDraft = {
  title: string;
  calories: number;
  protein: number;
  barcode?: string;
};

type FoodCatalogItem = {
  barcode: string;
  title: string;
  calories: number;
  protein: number;
};

type WorkoutHistoryEntry = {
  id: string;
  date: string;
  workoutName: string;
  duration: number;
  exercisesCompleted: number;
  totalSets: number;
  totalVolume: number;
  calories: number;
  averageRpe: number;
  prs: number;
  muscleGroups: string[];
};

type Readiness = {
  sleep: number;
  soreness: number;
  energy: number;
  stress: number;
  motivation: number;
};

type OverloadRecommendation = {
  status: string;
  lastTime: string;
  today: string;
  nextTime: string;
};

const barcodeTypes: BarcodeType[] = ["ean13", "ean8", "upc_a", "upc_e", "qr", "code128"];

const colors = {
  // Neon green dark theme
  panel: "#0D0D0D",
  panelSoft: "#1A1A1A",
  panelLift: "#242424",
  ink: "#0D0D0D",
  black: "#000000",
  cream: "#FFFFFF",
  white: "#FFFFFF",
  text: "#FFFFFF",
  softText: "#FFFFFF",
  muted: "#A0A0A0",
  inkMuted: "#555555",
  border: "#242424",
  lime: "#39FF14",
  limeDim: "#2ACC10",
  limeSoft: "rgba(57,255,20,0.15)",
  blue: "#8BD8FF",
  red: "#FF4444",
  warning: "#FFB830"
};

const motivationTips = [
  "Stay hydrated: Muscles are 75% water. A 2% drop in hydration degrades performance.",
  "Focus on tempo: Controlled eccentrics build double the muscle fiber density.",
  "Lock in your core: Brace hard before pressing to stabilize your spine.",
  "Steps trigger recovery: Walking increases blood flow and flushes metabolic waste.",
  "Consistency beats intensity: Showing up daily builds permanent neural habits.",
  "Macro target: Aim for 2.0g protein per kg of bodyweight to optimize protein synthesis.",
  "Rest properly: 2-3 minutes between compound sets maximizes ATP replenishment."
];

const fonts = {
  regular: "ClashDisplay-Regular",
  medium: "ClashDisplay-Medium",
  semibold: "ClashDisplay-Semibold",
  bold: "ClashDisplay-Bold"
};

const flatSurface = {};
const flatActionSurface = {};
const flatDepth = {};
const flatPanelDepth = {};
const flatProgressFill = {};

const exerciseImages = {
  bench: require("./assets/exercises/bench-press.png"),
  incline: require("./assets/exercises/incline-dumbbell-press.png"),
  machine: require("./assets/exercises/machine-chest-press.png")
};

const preloadedExerciseMedia = new Set<string>();

function preloadExerciseMedia(exercise?: Exercise) {
  if (!exercise || preloadedExerciseMedia.has(exercise.id)) {
    return;
  }

  preloadedExerciseMedia.add(exercise.id);

  if (typeof exercise.image === "number") {
    const asset = Asset.fromModule(exercise.image);
    void asset
      .downloadAsync()
      .then(() => {
        const uri = asset.localUri ?? asset.uri;
        if (uri) {
          return Image.prefetch(uri);
        }
        return undefined;
      })
      .catch(() => undefined);
    return;
  }

  const source = Array.isArray(exercise.image) ? exercise.image[0] : exercise.image;
  if (source && typeof source === "object" && "uri" in source && source.uri) {
    void Image.prefetch(source.uri).catch(() => undefined);
  }
}

const bodyParts: BodyPart[] = ["Upper", "Lower", "Legs", "Core", "Cardio"];

const baseExercises: Exercise[] = [
  // Upper Body
  {
    id: "bench",
    name: "Barbell Bench Press",
    tag: "Chest",
    group: "Upper",
    primary: "Chest",
    secondary: "Triceps, shoulders",
    cue: "Lie on bench, grip slightly wider than shoulder width, lower to mid-chest and press.",
    image: exerciseImages.bench,
    prescription: "4 sets x 6-10 reps"
  },
  {
    id: "incline",
    name: "Incline Dumbbell Press",
    tag: "Upper chest",
    group: "Upper",
    primary: "Chest",
    secondary: "Front delts",
    cue: "Set the bench to 30 degrees, control the stretch, then drive the bells up together.",
    image: exerciseImages.incline,
    prescription: "3 sets x 8-12 reps"
  },
  {
    id: "machine",
    name: "Machine Chest Press",
    tag: "Chest",
    group: "Upper",
    primary: "Chest",
    secondary: "Triceps",
    cue: "Brace your back into the pad, press evenly, and pause just before lockout.",
    image: exerciseImages.machine,
    prescription: "3 sets x 10-15 reps",
    requiresMachine: true
  },
  {
    id: "pullup",
    name: "Pull Up",
    tag: "Back",
    group: "Upper",
    primary: "Lats",
    secondary: "Biceps, rear delts",
    cue: "Start from a dead hang, drive elbows to your ribs, and lead with the chest.",
    image: exerciseImages.incline,
    prescription: "4 sets x 6-10 reps"
  },
  {
    id: "ohp",
    name: "Overhead Press",
    tag: "Shoulders",
    group: "Upper",
    primary: "Delts",
    secondary: "Triceps",
    cue: "Brace the core, press the bar over the crown, and lock out with biceps by the ears.",
    image: exerciseImages.machine,
    prescription: "4 sets x 6-8 reps"
  },
  // Lower Body
  {
    id: "rdl",
    name: "Romanian Deadlift",
    tag: "Hamstrings",
    group: "Lower",
    primary: "Hamstrings",
    secondary: "Glutes, lower back",
    cue: "Hinge at the hips, keep the bar close, and feel the stretch before standing tall.",
    image: exerciseImages.bench,
    prescription: "4 sets x 8-10 reps"
  },
  {
    id: "hipthrust",
    name: "Hip Thrust",
    tag: "Glutes",
    group: "Lower",
    primary: "Glutes",
    secondary: "Hamstrings",
    cue: "Drive through the heels, squeeze the glutes at the top, and keep the chin tucked.",
    image: exerciseImages.machine,
    prescription: "3 sets x 10-12 reps"
  },
  {
    id: "backext",
    name: "Back Extension",
    tag: "Posterior",
    group: "Lower",
    primary: "Lower back",
    secondary: "Glutes, hamstrings",
    cue: "Round and extend the spine under control; avoid hyperextending at the top.",
    image: exerciseImages.incline,
    prescription: "3 sets x 12-15 reps"
  },
  // Legs
  {
    id: "squat",
    name: "Back Squat",
    tag: "Quads",
    group: "Legs",
    primary: "Quads",
    secondary: "Glutes, core",
    cue: "Sit between your hips, knees tracking the toes, and drive up through mid-foot.",
    image: exerciseImages.bench,
    prescription: "5 sets x 5 reps"
  },
  {
    id: "legpress",
    name: "Leg Press",
    tag: "Quads",
    group: "Legs",
    primary: "Quads",
    secondary: "Glutes",
    cue: "Lower until the knees reach 90 degrees, then press without locking out hard.",
    image: exerciseImages.machine,
    prescription: "4 sets x 10-12 reps",
    requiresMachine: true
  },
  {
    id: "lunge",
    name: "Walking Lunge",
    tag: "Legs",
    group: "Legs",
    primary: "Quads",
    secondary: "Glutes, hamstrings",
    cue: "Step long, drop the back knee, and push through the front heel to rise.",
    image: exerciseImages.incline,
    prescription: "3 sets x 12 steps"
  },
  {
    id: "calf",
    name: "Standing Calf Raise",
    tag: "Calves",
    group: "Legs",
    primary: "Calves",
    secondary: "—",
    cue: "Rise onto the toes for a full contraction, pause, then lower into a deep stretch.",
    image: exerciseImages.bench,
    prescription: "4 sets x 15 reps"
  },
  // Core
  {
    id: "plank",
    name: "Plank",
    tag: "Core",
    group: "Core",
    primary: "Abs",
    secondary: "Obliques",
    cue: "Stack shoulders over elbows, brace hard, and keep a straight line head to heel.",
    image: exerciseImages.machine,
    prescription: "3 sets x 45 sec"
  },
  {
    id: "legraise",
    name: "Hanging Leg Raise",
    tag: "Core",
    group: "Core",
    primary: "Lower abs",
    secondary: "Hip flexors",
    cue: "Curl the pelvis up, control the descent, and avoid swinging for momentum.",
    image: exerciseImages.incline,
    prescription: "3 sets x 12 reps"
  },
  {
    id: "crunch",
    name: "Cable Crunch",
    tag: "Core",
    group: "Core",
    primary: "Abs",
    secondary: "Obliques",
    cue: "Crunch the ribs toward the hips and keep tension on the abs the whole set.",
    image: exerciseImages.bench,
    prescription: "3 sets x 15 reps",
    requiresMachine: true
  },
  // Cardio
  {
    id: "burpee",
    name: "Burpee",
    tag: "Cardio",
    group: "Cardio",
    primary: "Full body",
    secondary: "Conditioning",
    cue: "Move smoothly chest-to-floor and explode into the jump each rep.",
    image: exerciseImages.incline,
    prescription: "4 rounds x 12 reps"
  },
  {
    id: "climber",
    name: "Mountain Climber",
    tag: "Cardio",
    group: "Cardio",
    primary: "Core",
    secondary: "Conditioning",
    cue: "Keep the hips low and drive the knees quickly while holding a solid plank.",
    image: exerciseImages.machine,
    prescription: "4 rounds x 40 sec"
  },
  {
    id: "row",
    name: "Rowing Intervals",
    tag: "Cardio",
    group: "Cardio",
    primary: "Full body",
    secondary: "Conditioning",
    cue: "Drive with the legs first, then swing and pull; recover in the reverse order.",
    image: exerciseImages.bench,
    prescription: "6 rounds x 250m",
    requiresMachine: true
  }
];

const noEquipmentImageByGroup: Record<BodyPart, ImageSourcePropType> = {
  Upper: exerciseImages.incline,
  Lower: exerciseImages.machine,
  Legs: exerciseImages.bench,
  Core: exerciseImages.machine,
  Cardio: exerciseImages.incline
};

const noEquipmentExerciseGroups: Array<{
  group: BodyPart;
  tag: string;
  primary: string;
  secondary: string;
  prescription: string;
  names: string[];
}> = [
  {
    group: "Upper",
    tag: "Bodyweight",
    primary: "Upper body",
    secondary: "Chest, shoulders, arms, back",
    prescription: "3 sets x 8-15 reps",
    names: [
      "Push Up",
      "Knee Push Up",
      "Wide Push Up",
      "Diamond Push Up",
      "Pike Push Up",
      "Hindu Push Up",
      "Archer Push Up",
      "Hand Release Push Up",
      "Spiderman Push Up",
      "Scapular Push Up",
      "Cobra Push Up",
      "Push Up Hold",
      "Shoulder Tap",
      "Plank Shoulder Tap",
      "Bear Shoulder Tap",
      "Wall Push Up",
      "Prone Y Raise",
      "Prone T Raise",
      "Prone W Raise",
      "Arm Hauler",
      "Inchworm Walkout",
      "Commando Plank"
    ]
  },
  {
    group: "Lower",
    tag: "Glutes",
    primary: "Posterior chain",
    secondary: "Glutes, hamstrings, hips",
    prescription: "3 sets x 12-20 reps",
    names: [
      "Glute Bridge",
      "Single Leg Glute Bridge",
      "Glute Bridge March",
      "Frog Pump",
      "Hip Hinge Reach",
      "Bodyweight Good Morning",
      "Donkey Kick",
      "Fire Hydrant",
      "Kneeling Hip Extension",
      "Side Lying Leg Lift",
      "Side Lying Clamshell",
      "Quadruped Hip Circle",
      "Prone Leg Lift",
      "Hamstring Walkout",
      "Tabletop Bridge",
      "Reverse Plank Leg Lift",
      "Standing Kickback",
      "Standing Hip Abduction",
      "Hip Airplane Reach",
      "Squat To Hinge",
      "Cossack Shift",
      "Bridge Pulse"
    ]
  },
  {
    group: "Legs",
    tag: "Legs",
    primary: "Legs",
    secondary: "Quads, glutes, calves",
    prescription: "3 sets x 10-18 reps",
    names: [
      "Bodyweight Squat",
      "Air Squat",
      "Jump Squat",
      "Split Squat",
      "Reverse Lunge",
      "Forward Lunge",
      "Lateral Lunge",
      "Curtsy Lunge",
      "Walking Lunge",
      "Step Back Lunge",
      "Skater Squat",
      "Pistol Squat",
      "Assisted Pistol Squat",
      "Sissy Squat",
      "Wall Sit",
      "Calf Raise",
      "Single Leg Calf Raise",
      "Toe Raise",
      "Squat Pulse",
      "Squat Hold",
      "Lunge Pulse",
      "Duck Walk"
    ]
  },
  {
    group: "Core",
    tag: "Core",
    primary: "Core",
    secondary: "Abs, obliques, trunk control",
    prescription: "3 sets x 30-45 sec",
    names: [
      "Forearm Plank",
      "High Plank",
      "Side Plank",
      "Reverse Plank",
      "Dead Bug",
      "Hollow Hold",
      "Hollow Rock",
      "Bicycle Crunch",
      "Reverse Crunch",
      "Sit Up",
      "Toe Touch Crunch",
      "V Up",
      "Tuck Up",
      "Russian Twist",
      "Heel Tap",
      "Flutter Kick",
      "Scissor Kick",
      "Plank Jack",
      "Plank Hip Dip",
      "Bird Dog",
      "Bear Crawl Hold",
      "Mountain Climber"
    ]
  },
  {
    group: "Cardio",
    tag: "Cardio",
    primary: "Conditioning",
    secondary: "Full body",
    prescription: "4 rounds x 30-45 sec",
    names: [
      "Jumping Jack",
      "Seal Jack",
      "Star Jump",
      "High Knees",
      "Butt Kicks",
      "Skater Hop",
      "Squat Thrust",
      "Burpee",
      "Half Burpee",
      "Fast Feet",
      "Line Hop",
      "Lateral Shuffle",
      "Plank Jack Sprint",
      "Cross Body Mountain Climber",
      "Running In Place",
      "Sprinter Step",
      "Simulated Jump Rope",
      "Tuck Jump",
      "Broad Jump",
      "Crab Toe Touch",
      "Bear Crawl",
      "Carioca Step"
    ]
  }
];

function slugifyExerciseName(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

const noEquipmentExercises = noEquipmentExerciseGroups.reduce<Exercise[]>((items, group) => {
  group.names.forEach((name) => {
    items.push({
      id: `bodyweight-${slugifyExerciseName(name)}`,
      name,
      tag: group.tag,
      group: group.group,
      primary: group.primary,
      secondary: group.secondary,
      cue: `No equipment needed. Move with control, brace your core, and keep each rep clean.`,
      image: noEquipmentImageByGroup[group.group],
      prescription: group.prescription,
      noEquipment: true
    });
  });

  return items;
}, []);

const exercises: Exercise[] = [...baseExercises, ...noEquipmentExercises];
const initialExerciseIndex = Math.max(0, exercises.findIndex((exercise) => exercise.noEquipment));

const plans: TrainingPlan[] = [
  {
    id: "push",
    name: "Push Day",
    phase: "Week 4 / Day 1",
    days: "Mon, Thu",
    progress: 0,
    emphasis: "Strength press cycle",
    accent: colors.lime
  },
  {
    id: "hypertrophy",
    name: "Mass Engine",
    phase: "Week 2 / Day 3",
    days: "Tue, Fri",
    progress: 0,
    emphasis: "Volume and tempo",
    accent: colors.lime
  },
  {
    id: "engine",
    name: "Conditioning",
    phase: "Week 1 / Day 2",
    days: "Wed, Sat",
    progress: 0,
    emphasis: "Intervals and sleds",
    accent: colors.lime
  }
];

const tabItems: Array<{ key: TabKey; label: string; icon: IconName }> = [
  { key: "workout", label: "Home", icon: "home-outline" },
  { key: "plans", label: "Plans", icon: "clipboard-outline" },
  { key: "progress", label: "Progress", icon: "analytics-outline" },
  { key: "nutrition", label: "Nutrition", icon: "restaurant-outline" },
  { key: "train", label: "Workout", icon: "barbell-outline" }
];

function Text(props: ComponentProps<typeof NativeText>) {
  return <NativeText {...props} style={[{ fontFamily: fonts.regular }, props.style]} />;
}

function formatTime(totalSeconds: number) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function formatWorkoutTime(totalSeconds: number) {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function formatDuration(totalSeconds: number) {
  const minutes = Math.max(1, Math.round(totalSeconds / 60));
  return `${minutes} min`;
}

function formatDateLabel(date = new Date()) {
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function parseNumber(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

function calculateVolume(sets: WorkoutSet[]) {
  return Math.round(sets.filter((set) => set.done).reduce((sum, set) => sum + set.weight * set.reps, 0));
}

function calculateAverageRpe(sets: WorkoutSet[]) {
  const rpeValues = sets.map((set) => set.rpe).filter((rpe): rpe is number => rpe !== null);
  if (!rpeValues.length) {
    return 0;
  }
  return Number((rpeValues.reduce((sum, rpe) => sum + rpe, 0) / rpeValues.length).toFixed(1));
}

function estimatePrs(sets: WorkoutSet[], history: WorkoutHistoryEntry[]) {
  const completed = sets.filter((set) => set.done);
  if (!completed.length) {
    return 0;
  }
  const bestHistoricalVolume = history.reduce((best, entry) => Math.max(best, entry.totalVolume), 0);
  const currentVolume = calculateVolume(completed);
  const bestTopSet = Math.max(...completed.map((set) => set.weight));
  return (currentVolume > bestHistoricalVolume && bestHistoricalVolume > 0 ? 1 : 0) + (bestTopSet >= 90 ? 1 : 0);
}

function getReadinessScore(readiness: Readiness) {
  const positive = readiness.sleep + readiness.energy + readiness.motivation;
  const recovered = 6 - readiness.soreness;
  const calm = 6 - readiness.stress;
  return Math.round(((positive + recovered + calm) / 25) * 100);
}

function getReadinessAdvice(score: number) {
  if (score >= 82) {
    return "Push hard today. Heavy sets can live around RPE 8-9.";
  }
  if (score >= 65) {
    return "Train normally, but keep RPE under 8.";
  }
  if (score >= 45) {
    return "Keep the workout lighter and prioritize clean reps.";
  }
  return "Recover today. Walk, hydrate, and save heavy loading for tomorrow.";
}

function getOverloadRecommendation(exercise: Exercise, sets: WorkoutSet[], history: WorkoutHistoryEntry[]): OverloadRecommendation {
  const completed = sets.filter((set) => set.done);
  if (!completed.length) {
    return {
      status: "Log your first working set",
      lastTime: history[0] ? `${history[0].totalVolume.toLocaleString()}kg session volume` : "No completed workouts yet",
      today: "No set completed",
      nextTime: `Start ${exercise.name} at a smooth RPE 7`
    };
  }

  const bestSet = completed.reduce((best, set) => {
    const score = set.weight * set.reps;
    return score > best.weight * best.reps ? set : best;
  }, completed[0]);
  const highRpe = bestSet.rpe !== null && bestSet.rpe >= 9;
  const easyTopSet = bestSet.rpe !== null && bestSet.rpe <= 8 && bestSet.reps >= 10;
  const stuck = history.slice(0, 3).length >= 3 && history.slice(0, 3).every((entry) => entry.prs === 0);

  if (stuck) {
    return {
      status: "You are stuck for 3 sessions",
      lastTime: `${history[0].workoutName}: ${history[0].totalVolume.toLocaleString()}kg volume`,
      today: `${bestSet.weight}kg x ${bestSet.reps}`,
      nextTime: "Deload 5% or swap the exercise for a close alternative"
    };
  }

  if (highRpe && bestSet.reps <= 6) {
    return {
      status: "Reduce weight, form likely broke",
      lastTime: history[0] ? `${history[0].totalVolume.toLocaleString()}kg session volume` : "First logged session",
      today: `${bestSet.weight}kg x ${bestSet.reps} @ RPE ${bestSet.rpe}`,
      nextTime: `Try ${Math.max(0, bestSet.weight - 2.5)}kg x ${bestSet.reps + 1}`
    };
  }

  if (easyTopSet) {
    return {
      status: "Increase weight next time",
      lastTime: history[0] ? `${history[0].totalVolume.toLocaleString()}kg session volume` : "First logged session",
      today: `${bestSet.weight}kg x ${bestSet.reps}`,
      nextTime: `Try ${Number((bestSet.weight + 2.5).toFixed(1))}kg x 8-10`
    };
  }

  if (bestSet.reps >= 8) {
    return {
      status: "Add 1-2 reps next time",
      lastTime: history[0] ? `${history[0].totalSets} sets completed` : "First logged session",
      today: `${bestSet.weight}kg x ${bestSet.reps}`,
      nextTime: `Repeat ${bestSet.weight}kg and chase ${bestSet.reps + 1}-${bestSet.reps + 2} reps`
    };
  }

  return {
    status: "Repeat same weight",
    lastTime: history[0] ? `${history[0].totalVolume.toLocaleString()}kg session volume` : "First logged session",
    today: `${bestSet.weight}kg x ${bestSet.reps}`,
    nextTime: `Keep ${bestSet.weight}kg until you own 8+ reps`
  };
}

function titleFromBarcode(barcode: string) {
  return barcode ? `Scanned food ${barcode.slice(-6)}` : "Scanned food";
}

function parseFoodPayload(data: string, catalog: FoodCatalogItem[]): FoodDraft {
  const catalogItem = catalog.find((item) => item.barcode === data);
  if (catalogItem) {
    return {
      title: catalogItem.title,
      calories: catalogItem.calories,
      protein: catalogItem.protein,
      barcode: catalogItem.barcode
    };
  }

  try {
    const parsed = JSON.parse(data) as Partial<Record<"title" | "name" | "calories" | "kcal" | "protein", unknown>>;
    const calories = parseNumber(parsed.calories ?? parsed.kcal);
    const protein = parseNumber(parsed.protein);
    if (calories || protein || parsed.title || parsed.name) {
      return {
        title: String(parsed.title ?? parsed.name ?? titleFromBarcode(data)),
        calories,
        protein,
        barcode: data
      };
    }
  } catch {
    // Plain barcodes and URLs are handled below.
  }

  try {
    const url = new URL(data);
    const calories = parseNumber(url.searchParams.get("calories") ?? url.searchParams.get("kcal"));
    const protein = parseNumber(url.searchParams.get("protein"));
    const title = url.searchParams.get("title") ?? url.searchParams.get("name");
    if (calories || protein || title) {
      return {
        title: title ?? titleFromBarcode(data),
        calories,
        protein,
        barcode: data
      };
    }
  } catch {
    // Not a URL.
  }

  return {
    title: titleFromBarcode(data),
    calories: 0,
    protein: 0,
    barcode: data
  };
}

function ProgressBar({ value, color = colors.lime }: { value: number; color?: string }) {
  return (
    <View style={styles.progressTrack}>
      <View style={[styles.progressFill, { width: `${Math.min(value, 1) * 100}%`, backgroundColor: color }]} />
    </View>
  );
}

function Pill({
  label,
  active,
  onPress
}: {
  label: string;
  active?: boolean;
  onPress?: () => void;
}) {
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.82} style={[styles.pill, active && styles.pillActive]}>
      <Text style={[styles.pillText, active && styles.pillTextActive]}>{label}</Text>
    </TouchableOpacity>
  );
}

function CelebrationModal({
  visible,
  title,
  subtitle,
  onClose
}: {
  visible: boolean;
  title: string;
  subtitle: string;
  onClose: () => void;
}) {
  if (!visible) return null;

  return (
    <Modal animationType="fade" transparent visible={visible} onRequestClose={onClose}>
      <View style={styles.celebrationBackdrop}>
        <View style={styles.particleContainer}>
          {Array.from({ length: 30 }).map((_, i) => {
            const randomLeft = `${(i * 13) % 100}%`;
            const randomTop = `${(i * 17) % 100}%`;
            const randomColor = i % 3 === 0 ? colors.lime : i % 3 === 1 ? colors.lime : colors.blue;
            const randomSize = 8 + (i % 3) * 6;
            return (
              <View
                key={i}
                style={[
                  styles.particle,
                  {
                    left: randomLeft as any,
                    top: randomTop as any,
                    backgroundColor: randomColor,
                    width: randomSize,
                    height: randomSize,
                    borderRadius: randomSize / 2,
                    opacity: 0.35 + (i % 4) * 0.15
                  }
                ]}
              />
            );
          })}
        </View>

        <View style={styles.celebrationCard}>
          <View style={styles.celebrationIconCircle}>
            <Ionicons name="trophy" size={54} color={colors.lime} />
          </View>
          <Text style={styles.celebrationCongrats}>Congratulations</Text>
          <Text style={styles.celebrationTitle}>{title}</Text>
          <Text style={styles.celebrationSubtitle}>{subtitle}</Text>
          
          <TouchableOpacity activeOpacity={0.86} style={styles.celebrationButton} onPress={onClose}>
            <Text style={styles.celebrationButtonText}>Keep Crushing It</Text>
            <Ionicons name="flash" size={18} color={colors.black} />
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

function DailyHealthScoreCard({ score }: { score: number }) {
  let level = "Beginner";
  let color = colors.muted;
  let tip = "Hydrate and start moving. Log your steps to lift the score!";

  if (score >= 100) {
    level = "Ultimate Athlete";
    color = colors.lime;
    tip = "Flawless day! You reached peak performance across all disciplines.";
  } else if (score >= 75) {
    level = "Champion Status";
    color = colors.lime;
    tip = "Outstanding effort! Almost all health and fitness metrics met.";
  } else if (score >= 45) {
    level = "Core Builder";
    color = colors.lime;
    tip = "Solid work! Halfway to your athletic goal sheet. Keep tracking.";
  } else if (score >= 15) {
    level = "Active Starter";
    color = colors.lime;
    tip = "Nice start. Complete your workout and drink water to charge up.";
  }

  return (
    <View style={styles.healthScoreCard}>
      <View style={styles.healthScoreRow}>
        <View style={styles.healthScoreDetails}>
          <Text style={styles.greenEyebrow}>Daily Health Score</Text>
          <Text style={[styles.healthScoreTitle, { color }]}>{level}</Text>
          <Text style={styles.healthScoreTip}>{tip}</Text>
        </View>
        <View style={[styles.healthScoreRing, { borderColor: color }]}>
          <Text style={styles.healthScoreText}>{score}%</Text>
        </View>
      </View>
      <View style={styles.scoreBarTrack}>
        <View style={[styles.scoreBarFill, { width: `${score}%`, backgroundColor: color }]} />
      </View>
    </View>
  );
}

function DailyMissionCard({
  mission,
  score,
  stepsToday,
  stepGoal,
  waterToday,
  workoutStatus
}: {
  mission: string;
  score: number;
  stepsToday: number;
  stepGoal: number;
  waterToday: number;
  workoutStatus: string;
}) {
  const level = score >= 75 ? "Champion Status" : score >= 45 ? "Core Builder" : score >= 15 ? "Active Beginner" : "Beginner";
  const waterLiters = waterToday / 1000;

  return (
    <View style={styles.dailyMissionCard}>
      <View style={styles.activityHeaderRow}>
        <View>
          <Text style={styles.activityTitle}>Your Activity</Text>
          <Text style={styles.activityDate}>June 2026</Text>
        </View>
        <View style={styles.infinityBadge}>
          <Ionicons name="infinite" size={24} color={colors.lime} />
        </View>
      </View>
      <View style={styles.weekStrip}>
        {["M", "T", "W", "T", "F", "S", "S"].map((day, index) => (
          <View key={`${day}-${index}`} style={[styles.dayPill, index === 3 && styles.dayPillActive]}>
            <Text style={[styles.dayText, index === 3 && styles.dayTextActive]}>{day}</Text>
            <Text style={[styles.dayNumber, index === 3 && styles.dayTextActive]}>{24 + index}</Text>
          </View>
        ))}
      </View>
      <View style={styles.dailyMissionTop}>
        <View style={styles.dailyMissionCopy}>
          <Text style={[styles.sectionLabel, styles.sectionLabelInk]}>Today's Challenge</Text>
          <Text style={styles.dailyMissionTitle}>{score}% — {level}</Text>
          <Text style={styles.dailyMissionText}>{mission}</Text>
        </View>
        <View style={styles.missionRing}>
          <Text style={styles.missionRingText}>{score}%</Text>
        </View>
      </View>
      <View style={styles.missionStatsRow}>
        <MiniFactor label="Steps" value={`${(stepsToday / 1000).toFixed(1)}k / ${(stepGoal / 1000).toFixed(0)}k`} />
        <MiniFactor label="Water" value={`${waterLiters.toFixed(1)}L / 3L`} />
        <MiniFactor label="Workout" value={workoutStatus} />
      </View>
    </View>
  );
}

function MiniFactor({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.miniFactor}>
      <Text style={styles.miniFactorLabel}>{label}</Text>
      <Text style={styles.miniFactorValue}>{value}</Text>
    </View>
  );
}

function NextBestActionCard({
  onLogMeal,
  onStartWorkout,
  selectedPlan,
  workoutRunning
}: {
  onLogMeal: () => void;
  onStartWorkout: () => void;
  selectedPlan: TrainingPlan;
  workoutRunning: boolean;
}) {
  return (
    <View style={styles.commandCard}>
      <Text style={styles.sectionLabel}>Next Best Action</Text>
      <Text style={styles.commandText}>
        Start {selectedPlan.name} now. After workout, take 25g protein and walk 10 minutes.
      </Text>
      <View style={styles.commandActions}>
        <TouchableOpacity activeOpacity={0.86} style={styles.primaryCtaButton} onPress={onStartWorkout}>
          <Text style={styles.primaryCtaText}>{workoutRunning ? "Pause" : "Start Workout"}</Text>
        </TouchableOpacity>
        <TouchableOpacity activeOpacity={0.82} style={styles.secondaryCtaButton} onPress={onLogMeal}>
          <Text style={styles.secondaryCtaText}>Log Meal</Text>
        </TouchableOpacity>
        <TouchableOpacity activeOpacity={0.82} style={styles.secondaryCtaButton}>
          <Text style={styles.secondaryCtaText}>Take Walk</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

function MetricTile({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <View style={styles.metricTile}>
      <Text style={styles.metricTileLabel}>{label}</Text>
      <Text style={[styles.metricTileValue, { color }]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
    </View>
  );
}

function TodayActivityCard({
  activeMinutes,
  calories,
  distanceKm,
  setStepGoal,
  stepGoal,
  stepStatus,
  stepsToday
}: {
  activeMinutes: number;
  calories: number;
  distanceKm: number;
  setStepGoal: (goal: number) => void;
  stepGoal: number;
  stepStatus: StepStatus;
  stepsToday: number;
}) {
  const progress = stepGoal > 0 ? stepsToday / stepGoal : 0;

  return (
    <View style={styles.activityCard}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionLabel}>Today's Activity</Text>
        {stepStatus === "Live" ? (
          <Text style={styles.liveSessionStatus}>Tracking</Text>
        ) : (
          <TouchableOpacity activeOpacity={0.82} style={styles.enableTrackingButton}>
            <Text style={styles.enableTrackingText}>Enable Tracking</Text>
          </TouchableOpacity>
        )}
      </View>
      {stepStatus !== "Live" ? <Text style={styles.activityHelpText}>Connect Health Data to count steps in real time.</Text> : null}
      <View style={styles.activityGrid}>
        <MiniStat label="Steps" value={`${stepsToday.toLocaleString()} / ${stepGoal.toLocaleString()}`} />
        <MiniStat label="Calories" value={`${calories}`} />
        <MiniStat label="Active minutes" value={`${activeMinutes}`} />
        <MiniStat label="Distance" value={`${distanceKm.toFixed(2)} km`} />
      </View>
      <ProgressBar value={progress} color={colors.lime} />
      <View style={styles.stepGoalControls}>
        <TouchableOpacity
          activeOpacity={0.84}
          style={styles.stepGoalButton}
          onPress={() => setStepGoal(Math.max(1000, stepGoal - 1000))}
        >
          <Ionicons name="remove" size={18} color={colors.text} />
        </TouchableOpacity>
        <TouchableOpacity activeOpacity={0.84} style={styles.stepGoalButton} onPress={() => setStepGoal(stepGoal + 1000)}>
          <Ionicons name="add" size={18} color={colors.text} />
        </TouchableOpacity>
      </View>
    </View>
  );
}


export default function App() {
  const [fontsLoaded] = useFonts({
    [fonts.regular]: require("./assets/fonts/ClashDisplay-Regular.ttf"),
    [fonts.medium]: require("./assets/fonts/ClashDisplay-Medium.ttf"),
    [fonts.semibold]: require("./assets/fonts/ClashDisplay-Semibold.ttf"),
    [fonts.bold]: require("./assets/fonts/ClashDisplay-Bold.ttf")
  });

  const { width } = useWindowDimensions();
  // Always render the app full-bleed, edge-to-edge across the entire viewport.
  const appWidth = width;

  const [activeTab, setActiveTab] = useState<TabKey>("workout");
  const [selectedPlan, setSelectedPlan] = useState<PlanId>("push");
  const [classes, setClasses] = useState<ClassSession[]>([]);
  const [meals, setMeals] = useState<MealEntry[]>([]);
  const [selectedMeal, setSelectedMeal] = useState<MealType>("Dinner");
  const [mealTitle, setMealTitle] = useState("");
  const [mealCalories, setMealCalories] = useState("");
  const [mealProtein, setMealProtein] = useState("");
  const [foodCatalog, setFoodCatalog] = useState<FoodCatalogItem[]>([]);
  const [className, setClassName] = useState("");
  const [classCoach, setClassCoach] = useState("");
  const [classTime, setClassTime] = useState("");
  const [exerciseIndex, setExerciseIndex] = useState(initialExerciseIndex);
  const [sets, setSets] = useState<WorkoutSet[]>([
    { id: 1, reps: 10, weight: 80, rpe: null, done: false },
    { id: 2, reps: 8, weight: 85, rpe: null, done: false },
    { id: 3, reps: 6, weight: 87.5, rpe: null, done: false },
    { id: 4, reps: 6, weight: 90, rpe: null, done: false }
  ]);
  const [workoutRunning, setWorkoutRunning] = useState(true);
  const [workoutSeconds, setWorkoutSeconds] = useState(0);
  const [restSeconds, setRestSeconds] = useState(0);
  const [stepsToday, setStepsToday] = useState(0);
  const [stepGoal, setStepGoal] = useState(10000);
  const [stepStatus, setStepStatus] = useState<StepStatus>("Checking");
  const [detailOpen, setDetailOpen] = useState(false);
  const [workoutHistory, setWorkoutHistory] = useState<WorkoutHistoryEntry[]>([]);
  const [finishVisible, setFinishVisible] = useState(false);
  const [latestWorkoutSummary, setLatestWorkoutSummary] = useState<WorkoutHistoryEntry | null>(null);
  const [readiness, setReadiness] = useState<Readiness>({
    sleep: 3,
    soreness: 2,
    energy: 3,
    stress: 2,
    motivation: 3
  });
  const [backupText, setBackupText] = useState("");
  const [substitutionFilter, setSubstitutionFilter] = useState<SubstitutionFilter>("Same muscle");

  // Recovery, Health score & Celebration States
  const [waterToday, setWaterToday] = useState(0);       // ml
  const [sleepToday, setSleepToday] = useState(0);       // Hours
  const [weightToday, setWeightToday] = useState(78.5);  // kg
  const [tipIndex, setTipIndex] = useState(0);           // Cycles through motivationTips
  const [celebrationVisible, setCelebrationVisible] = useState(false);
  const [celebrationMsg, setCelebrationMsg] = useState("");
  const [celebrationSub, setCelebrationSub] = useState("");

  // Milestone celebrate-once tracking flags
  const [celebratedStepGoal, setCelebratedStepGoal] = useState(false);
  const [celebratedAllSets, setCelebratedAllSets] = useState(false);
  const [celebratedMaxScore, setCelebratedMaxScore] = useState(false);

  useEffect(() => {
    if (!workoutRunning) {
      return undefined;
    }
    const timer = setInterval(() => setWorkoutSeconds((seconds) => seconds + 1), 1000);
    return () => clearInterval(timer);
  }, [workoutRunning]);

  useEffect(() => {
    if (restSeconds <= 0) {
      return undefined;
    }
    const timer = setInterval(() => setRestSeconds((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => clearInterval(timer);
  }, [restSeconds]);

  useEffect(() => {
    let subscription: Pedometer.Subscription | undefined;
    let mounted = true;
    let baselineSteps = 0;

    const startStepTracking = async () => {
      try {
        const available = await Pedometer.isAvailableAsync();
        if (!mounted) {
          return;
        }
        if (!available) {
          setStepStatus("Unavailable");
          return;
        }

        const permission = await Pedometer.requestPermissionsAsync();
        if (!mounted) {
          return;
        }
        if (!permission.granted) {
          setStepStatus("Permission needed");
          return;
        }

        const startOfDay = new Date();
        startOfDay.setHours(0, 0, 0, 0);
        const now = new Date();

        try {
          const result = await Pedometer.getStepCountAsync(startOfDay, now);
          baselineSteps = result.steps;
          if (mounted) {
            setStepsToday(result.steps);
          }
        } catch {
          baselineSteps = 0;
        }

        subscription = Pedometer.watchStepCount((result) => {
          setStepsToday(baselineSteps + result.steps);
          setStepStatus("Live");
        });
        setStepStatus("Live");
      } catch {
        if (mounted) {
          setStepStatus(Platform.OS === "web" ? "Unavailable" : "Permission needed");
        }
      }
    };

    startStepTracking();

    return () => {
      mounted = false;
      subscription?.remove();
    };
  }, []);

  const selectedPlanData = plans.find((plan) => plan.id === selectedPlan) ?? plans[0];
  const currentExercise = exercises[exerciseIndex];
  const upNext = useMemo(
    () =>
      exercises.filter(
        (exercise) =>
          exercise.group === currentExercise.group &&
          exercise.id !== currentExercise.id &&
          exercise.noEquipment
      ),
    [currentExercise]
  );
  const completedSets = sets.filter((set) => set.done).length;
  const totalVolume = useMemo(() => calculateVolume(sets), [sets]);
  const averageRpe = useMemo(() => calculateAverageRpe(sets), [sets]);
  const readinessScore = useMemo(() => getReadinessScore(readiness), [readiness]);
  const prsAchieved = useMemo(() => estimatePrs(sets, workoutHistory), [sets, workoutHistory]);
  const overloadRecommendation = useMemo(
    () => getOverloadRecommendation(currentExercise, sets, workoutHistory),
    [currentExercise, sets, workoutHistory]
  );
  const calories = Math.round((workoutSeconds / 60) * 8 + completedSets * 14);
  const intensity = useMemo(() => {
    const rpeValues = sets.map((set) => set.rpe).filter((rpe): rpe is number => rpe !== null);
    return rpeValues.length ? rpeValues.reduce((sum, rpe) => sum + rpe, 0) / rpeValues.length : 0;
  }, [sets]);
  const nutrition = useMemo(() => {
    const caloriesTotal = meals.reduce((sum, meal) => sum + meal.calories, 0);
    const proteinTotal = meals.reduce((sum, meal) => sum + meal.protein, 0);
    return { caloriesTotal, proteinTotal };
  }, [meals]);

  useEffect(() => {
    preloadExerciseMedia(upNext[0]);
    preloadExerciseMedia(upNext[1]);
  }, [upNext]);

  const dailyHealthScore = useMemo(() => {
    const stepRatio = stepGoal > 0 ? Math.min(1, stepsToday / stepGoal) : 0;
    const completedCount = sets.filter((set) => set.done).length;
    const setRatio = sets.length > 0 ? Math.min(1, completedCount / sets.length) : 0;
    
    const calorieTarget = 2400;
    const proteinTarget = 150;
    const calRatio = nutrition.caloriesTotal > 0 ? Math.min(1, nutrition.caloriesTotal / calorieTarget) : 0;
    const proteinRatio = proteinTarget > 0 ? Math.min(1, nutrition.proteinTotal / proteinTarget) : 0;
    const nutritionRatio = (calRatio + proteinRatio) / 2;

    const waterRatio = Math.min(1, waterToday / 2000);
    const sleepRatio = Math.min(1, sleepToday / 8);

    const score = (stepRatio * 25) + (setRatio * 35) + (nutritionRatio * 20) + (waterRatio * 10) + (sleepRatio * 10);
    return Math.round(score);
  }, [stepsToday, stepGoal, sets, nutrition, waterToday, sleepToday]);

  const activeBadges = useMemo(() => {
    return {
      stepChamp: stepsToday >= stepGoal && stepGoal > 0,
      ironAthlete: sets.length > 0 && sets.every((set) => set.done),
      hydroHero: waterToday >= 2000,
      sleepTitan: sleepToday >= 7,
      streakStarter: workoutSeconds > 10 || sets.some((set) => set.done)
    };
  }, [stepsToday, stepGoal, sets, waterToday, sleepToday, workoutSeconds]);

  useEffect(() => {
    if (stepsToday >= stepGoal && stepGoal > 0 && !celebratedStepGoal) {
      setCelebrationMsg("Step Champ!");
      setCelebrationSub(`You hit your goal of ${stepGoal.toLocaleString()} steps today!`);
      setCelebrationVisible(true);
      setCelebratedStepGoal(true);
    }
  }, [stepsToday, stepGoal, celebratedStepGoal]);

  useEffect(() => {
    const allDone = sets.length > 0 && sets.every((set) => set.done);
    if (allDone && !celebratedAllSets) {
      setCelebrationMsg("Iron Athlete!");
      setCelebrationSub("You checked off all sets! Superb strength block completed.");
      setCelebrationVisible(true);
      setCelebratedAllSets(true);
    } else if (!allDone && celebratedAllSets) {
      setCelebratedAllSets(false);
    }
  }, [sets, celebratedAllSets]);

  useEffect(() => {
    if (dailyHealthScore >= 100 && !celebratedMaxScore) {
      setCelebrationMsg("Peak Health Score!");
      setCelebrationSub("100% Health Score! You executed perfectly across all metrics today.");
      setCelebrationVisible(true);
      setCelebratedMaxScore(true);
    } else if (dailyHealthScore < 100 && celebratedMaxScore) {
      setCelebratedMaxScore(false);
    }
  }, [dailyHealthScore, celebratedMaxScore]);


  const adjustSet = (id: number, field: "reps" | "weight", amount: number) => {
    setSets((current) =>
      current.map((set) =>
        set.id === id
          ? {
              ...set,
              [field]: Math.max(field === "weight" ? 0 : 1, Number((set[field] + amount).toFixed(1)))
            }
          : set
      )
    );
  };

  const toggleSet = (id: number) => {
    setSets((current) =>
      current.map((set) =>
        set.id === id
          ? {
              ...set,
              done: !set.done,
              rpe: !set.done ? Math.min(10, 7 + completedSets) : null
            }
          : set
      )
    );
    setRestSeconds(75);
  };

  const addMeal = () => {
    const caloriesValue = Number(mealCalories);
    const proteinValue = Number(mealProtein);
    if (!mealTitle.trim() || Number.isNaN(caloriesValue) || Number.isNaN(proteinValue)) {
      return;
    }
    setMeals((current) => [
      {
        id: Date.now(),
        meal: selectedMeal,
        title: mealTitle.trim(),
        calories: caloriesValue,
        protein: proteinValue,
        source: "manual"
      },
      ...current
    ]);
    setMealTitle("");
    setMealCalories("");
    setMealProtein("");
  };

  const addFoodFromScanner = (draft: FoodDraft) => {
    if (!draft.title.trim()) {
      return;
    }
    setMeals((current) => [
      {
        id: Date.now(),
        meal: selectedMeal,
        title: draft.title.trim(),
        calories: Math.round(draft.calories),
        protein: Math.round(draft.protein),
        barcode: draft.barcode,
        source: "scanner"
      },
      ...current
    ]);

    const scannedBarcode = draft.barcode;
    if (scannedBarcode) {
      setFoodCatalog((current) => {
        const withoutMatch = current.filter((item) => item.barcode !== scannedBarcode);
        return [
          {
            barcode: scannedBarcode,
            title: draft.title.trim(),
            calories: Math.round(draft.calories),
            protein: Math.round(draft.protein)
          },
          ...withoutMatch
        ];
      });
    }
  };

  const toggleClassBooking = (id: string) => {
    setClasses((current) => current.map((item) => (item.id === id ? { ...item, booked: !item.booked } : item)));
  };

  const addClass = () => {
    if (!className.trim() || !classTime.trim()) {
      return;
    }
    setClasses((current) => [
      {
        id: String(Date.now()),
        name: className.trim(),
        coach: classCoach.trim() || "TBD",
        time: classTime.trim(),
        capacity: 1,
        booked: false,
        icon: "barbell-outline"
      },
      ...current
    ]);
    setClassName("");
    setClassCoach("");
    setClassTime("");
  };

  const finishWorkout = () => {
    const summary: WorkoutHistoryEntry = {
      id: String(Date.now()),
      date: formatDateLabel(),
      workoutName: selectedPlanData.name,
      duration: workoutSeconds,
      exercisesCompleted: completedSets > 0 ? Math.max(1, Math.min(exercises.length, Math.ceil(completedSets / 3))) : 0,
      totalSets: completedSets,
      totalVolume,
      calories,
      averageRpe,
      prs: prsAchieved,
      muscleGroups: ["Chest", "Shoulders", "Triceps"]
    };

    setWorkoutHistory((current) => [summary, ...current]);
    setLatestWorkoutSummary(summary);
    setWorkoutRunning(false);
    setFinishVisible(true);
  };

  const exportData = (format: "json" | "csv") => {
    if (format === "csv") {
      const rows = [
        "date,workoutName,durationMinutes,exercisesCompleted,totalSets,totalVolume,calories,averageRpe,prs",
        ...workoutHistory.map((entry) =>
          [
            entry.date,
            entry.workoutName,
            Math.round(entry.duration / 60),
            entry.exercisesCompleted,
            entry.totalSets,
            entry.totalVolume,
            entry.calories,
            entry.averageRpe,
            entry.prs
          ]
            .map((value) => `"${String(value).replace(/"/g, '""')}"`)
            .join(",")
        )
      ];
      setBackupText(rows.join("\n"));
      return;
    }

    setBackupText(
      JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          workoutHistory,
          meals,
          foodCatalog,
          classes,
          readiness,
          waterToday,
          sleepToday,
          weightToday,
          stepGoal
        },
        null,
        2
      )
    );
  };

  const importBackup = () => {
    try {
      const parsed = JSON.parse(backupText) as Partial<{
        workoutHistory: WorkoutHistoryEntry[];
        meals: MealEntry[];
        foodCatalog: FoodCatalogItem[];
        classes: ClassSession[];
        readiness: Readiness;
        waterToday: number;
        sleepToday: number;
        weightToday: number;
        stepGoal: number;
      }>;

      if (Array.isArray(parsed.workoutHistory)) {
        setWorkoutHistory(parsed.workoutHistory);
      }
      if (Array.isArray(parsed.meals)) {
        setMeals(parsed.meals);
      }
      if (Array.isArray(parsed.foodCatalog)) {
        setFoodCatalog(parsed.foodCatalog);
      }
      if (Array.isArray(parsed.classes)) {
        setClasses(parsed.classes);
      }
      if (parsed.readiness) {
        setReadiness(parsed.readiness);
      }
      if (typeof parsed.waterToday === "number") {
        setWaterToday(parsed.waterToday);
      }
      if (typeof parsed.sleepToday === "number") {
        setSleepToday(parsed.sleepToday);
      }
      if (typeof parsed.weightToday === "number") {
        setWeightToday(parsed.weightToday);
      }
      if (typeof parsed.stepGoal === "number") {
        setStepGoal(parsed.stepGoal);
      }
    } catch {
      setBackupText("Import failed. Paste a Uranium JSON backup, then tap Import Backup.");
    }
  };

  const resetLocalData = () => {
    setWorkoutHistory([]);
    setMeals([]);
    setFoodCatalog([]);
    setClasses([]);
    setSets((current) => current.map((set) => ({ ...set, done: false, rpe: null })));
    setWorkoutSeconds(0);
    setRestSeconds(0);
    setWaterToday(0);
    setSleepToday(0);
    setWeightToday(78.5);
    setReadiness({ sleep: 3, soreness: 2, energy: 3, stress: 2, motivation: 3 });
    setBackupText("Local Uranium data reset.");
  };

  const selectSubstitution = (exerciseId?: string) => {
    if (exerciseId) {
      const nextIndex = exercises.findIndex((exercise) => exercise.id === exerciseId);
      if (nextIndex >= 0) {
        setExerciseIndex(nextIndex);
      }
    }
    setDetailOpen(false);
  };

  if (!fontsLoaded) {
    return (
      <SafeAreaView style={styles.loading}>
        <StatusBar style="light" />
        <Text style={styles.loadingText}>Loading Uranium</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="light" />
      <View style={[styles.phoneFrame, styles.phoneFrameCompact, { width: appWidth }]}>
        <Header streakDays={completedSets > 0 || stepsToday > 0 ? 1 : 0} />
        <View style={styles.contentShell}>
          {activeTab === "workout" ? (
            <WorkoutTab
              calories={calories}
              currentExercise={currentExercise}
              intensity={intensity}
              onAdjustSet={adjustSet}
              onOpenDetails={() => setDetailOpen(true)}
              onSelectExercise={setExerciseIndex}
              onToggleRunning={() => setWorkoutRunning((running) => !running)}
              onToggleSet={toggleSet}
              restSeconds={restSeconds}
              selectedPlan={selectedPlanData}
              sets={sets}
              setRestSeconds={setRestSeconds}
              stepGoal={stepGoal}
              stepStatus={stepStatus}
              stepsToday={stepsToday}
              setStepGoal={setStepGoal}
              upNext={upNext}
              workoutRunning={workoutRunning}
              workoutSeconds={workoutSeconds}
              dailyHealthScore={dailyHealthScore}
              tipIndex={tipIndex}
              setTipIndex={setTipIndex}
              waterToday={waterToday}
              onOpenNutrition={() => setActiveTab("nutrition")}
              onFinishWorkout={finishWorkout}
              overloadRecommendation={overloadRecommendation}
              readinessScore={readinessScore}
            />
          ) : null}
          {activeTab === "plans" ? (
            <ScrollView
              style={styles.scroll}
              contentContainerStyle={styles.scrollContent}
              showsVerticalScrollIndicator={false}
            >
              <PlansTab selectedPlan={selectedPlan} selectedPlanData={selectedPlanData} onSelectPlan={setSelectedPlan} />
            </ScrollView>
          ) : null}
          {activeTab === "progress" ? (
            <ProgressTab
              activeBadges={activeBadges}
              completedSets={completedSets}
              dailyHealthScore={dailyHealthScore}
              nutrition={nutrition}
              selectedPlan={selectedPlanData}
              stepGoal={stepGoal}
              stepsToday={stepsToday}
              weightToday={weightToday}
              workoutHistory={workoutHistory}
            />
          ) : null}
          {activeTab === "nutrition" ? (
            <ScrollView
              style={styles.scroll}
              contentContainerStyle={styles.scrollContent}
              showsVerticalScrollIndicator={false}
            >
              <NutritionTab
                foodCatalog={foodCatalog}
                mealCalories={mealCalories}
                mealProtein={mealProtein}
                mealTitle={mealTitle}
                meals={meals}
                nutrition={nutrition}
                onAddMeal={addMeal}
                onAddFoodFromScanner={addFoodFromScanner}
                selectedMeal={selectedMeal}
                setMealCalories={setMealCalories}
                setMealProtein={setMealProtein}
                setMealTitle={setMealTitle}
                setSelectedMeal={setSelectedMeal}
                waterToday={waterToday}
                setWaterToday={setWaterToday}
              />
            </ScrollView>
          ) : null}
          {activeTab === "train" ? (
            <WorkoutTrainingTab
              currentExercise={currentExercise}
              upNext={upNext}
              sets={sets}
              workoutRunning={workoutRunning}
              onToggleRunning={() => setWorkoutRunning((running) => !running)}
              onSelectExercise={setExerciseIndex}
              onBack={() => setActiveTab("workout")}
              onOpenDetails={() => setDetailOpen(true)}
            />
          ) : null}
        </View>
        <BottomNav activeTab={activeTab} onChange={setActiveTab} />
      </View>
      <ExerciseModal
        exercise={currentExercise}
        visible={detailOpen}
        onClose={() => setDetailOpen(false)}
        substitutionFilter={substitutionFilter}
        setSubstitutionFilter={setSubstitutionFilter}
        onSelectSubstitution={selectSubstitution}
      />
      <WorkoutFinishModal
        visible={finishVisible}
        summary={latestWorkoutSummary}
        readinessScore={readinessScore}
        onClose={() => setFinishVisible(false)}
        onOpenNutrition={() => {
          setFinishVisible(false);
          setActiveTab("nutrition");
        }}
      />
      <CelebrationModal
        visible={celebrationVisible}
        title={celebrationMsg}
        subtitle={celebrationSub}
        onClose={() => setCelebrationVisible(false)}
      />
    </SafeAreaView>
  );
}

function Header({ streakDays }: { streakDays: number }) {
  return (
    <View style={styles.header}>
      <View style={styles.brandLockup}>
        <View style={styles.brandMark}>
          <Ionicons name="flash" size={18} color={colors.black} />
        </View>
        <View>
          <Text style={styles.brand}>URANIUM</Text>
          <Text style={styles.brandSubline}>Fitness operating system</Text>
        </View>
      </View>
      <View style={styles.headerActions}>
        <View style={styles.streakChip}>
          <Ionicons name="flame" size={15} color={colors.lime} />
          <Text style={styles.streakChipText}>{streakDays} Day</Text>
        </View>
        <TouchableOpacity activeOpacity={0.82} style={styles.iconButton}>
          <Ionicons name="notifications-outline" size={23} color={colors.text} />
        </TouchableOpacity>
        <TouchableOpacity activeOpacity={0.82} style={styles.iconButton}>
          <Ionicons name="ellipsis-horizontal" size={25} color={colors.text} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

function MiniBars({ heights }: { heights: number[] }) {
  return (
    <View style={styles.miniBars}>
      {heights.map((h, index) => (
        <View key={index} style={[styles.miniBar, { height: 5 + h * 24 }]} />
      ))}
    </View>
  );
}

function HealthMetricCard({
  icon,
  label,
  value,
  unit,
  bars
}: {
  icon: IconName;
  label: string;
  value: string;
  unit: string;
  bars: number[];
}) {
  return (
    <View style={styles.healthMetricCard}>
      <View style={styles.healthMetricTop}>
        <Text style={styles.healthMetricLabel}>{label}</Text>
        <View style={styles.healthMetricIcon}>
          <Ionicons name={icon} size={15} color={colors.lime} />
        </View>
      </View>
      <Text style={styles.healthMetricValue}>{value}</Text>
      <View style={styles.healthMetricBottom}>
        <View style={styles.unitPill}>
          <Text style={styles.unitPillText}>{unit}</Text>
        </View>
        <MiniBars heights={bars} />
      </View>
    </View>
  );
}

function FeaturedWorkoutCard({
  exercise,
  calories,
  minutes,
  workoutRunning,
  onToggleRunning
}: {
  exercise: Exercise;
  calories: number;
  minutes: number;
  workoutRunning: boolean;
  onToggleRunning: () => void;
}) {
  return (
    <View style={styles.featuredCard}>
      <View style={styles.featuredCopy}>
        <Text style={[styles.sectionLabel, styles.sectionLabelInk]}>Today's Workout</Text>
        <Text style={styles.featuredTitle}>{exercise.primary}{"\n"}Exercise</Text>
        <View style={styles.featuredStatsRow}>
          <View style={styles.featuredStat}>
            <Ionicons name="flame" size={14} color={colors.black} />
            <Text style={styles.featuredStatText}>{calories} kcal</Text>
          </View>
          <View style={styles.featuredStat}>
            <Ionicons name="time-outline" size={14} color={colors.black} />
            <Text style={styles.featuredStatText}>{minutes} min</Text>
          </View>
        </View>
        <TouchableOpacity activeOpacity={0.85} style={styles.startNowButton} onPress={onToggleRunning}>
          <Ionicons name={workoutRunning ? "pause" : "play"} size={15} color={colors.lime} />
          <Text style={styles.startNowText}>{workoutRunning ? "Pause" : "Start Now"}</Text>
        </TouchableOpacity>
      </View>
      <Image source={exercise.image} style={styles.featuredImage} />
    </View>
  );
}

const ExerciseListRow = memo(function ExerciseListRow({
  exercise,
  onPress
}: {
  exercise: Exercise;
  onPress: (exerciseId: string) => void;
}) {
  return (
    <TouchableOpacity
      activeOpacity={0.86}
      style={styles.exerciseRow}
      onPress={() => onPress(exercise.id)}
    >
      <Image source={exercise.image} style={styles.exerciseThumb} />
      <View style={styles.exerciseRowCopy}>
        <View style={styles.exerciseRowHead}>
          <Text style={styles.exerciseRowTitle} numberOfLines={1}>{exercise.name}</Text>
          <View style={styles.rowTag}>
            <Text style={styles.rowTagText}>{exercise.tag}</Text>
          </View>
        </View>
        <View style={styles.exerciseMetaRow}>
          <Ionicons name="time-outline" size={14} color={colors.muted} />
          <Text style={styles.exerciseRowMeta}>15 minutes</Text>
          <Ionicons name="barbell-outline" size={14} color={colors.muted} style={styles.exerciseMetaGap} />
          <Text style={styles.exerciseRowMeta}>Beginner</Text>
        </View>
      </View>
    </TouchableOpacity>
  );
});

function WorkoutTab({
  calories,
  currentExercise,
  intensity,
  onAdjustSet,
  onOpenDetails,
  onSelectExercise,
  onToggleRunning,
  onToggleSet,
  restSeconds,
  selectedPlan,
  sets,
  setRestSeconds,
  stepGoal,
  stepStatus,
  stepsToday,
  setStepGoal,
  upNext,
  workoutRunning,
  workoutSeconds,
  dailyHealthScore,
  tipIndex,
  setTipIndex,
  waterToday,
  onOpenNutrition,
  onFinishWorkout,
  overloadRecommendation,
  readinessScore
}: {
  calories: number;
  currentExercise: Exercise;
  intensity: number;
  onAdjustSet: (id: number, field: "reps" | "weight", amount: number) => void;
  onOpenDetails: () => void;
  onSelectExercise: (index: number) => void;
  onToggleRunning: () => void;
  onToggleSet: (id: number) => void;
  restSeconds: number;
  selectedPlan: TrainingPlan;
  sets: WorkoutSet[];
  setRestSeconds: (seconds: number) => void;
  stepGoal: number;
  stepStatus: StepStatus;
  stepsToday: number;
  setStepGoal: (goal: number) => void;
  upNext: Exercise[];
  workoutRunning: boolean;
  workoutSeconds: number;
  dailyHealthScore: number;
  tipIndex: number;
  setTipIndex: (index: number) => void;
  waterToday: number;
  onOpenNutrition: () => void;
  onFinishWorkout: () => void;
  overloadRecommendation: OverloadRecommendation;
  readinessScore: number;
}) {
  const nextSet = sets.find((set) => !set.done) ?? sets[sets.length - 1];
  const completedSets = sets.filter((set) => set.done).length;
  const activeMinutes = Math.floor(workoutSeconds / 60);
  const distanceKm = stepsToday * 0.00078;
  const workoutStatus = completedSets === sets.length ? "Complete" : completedSets > 0 ? "In progress" : "Pending";
  const missionText =
    completedSets === 0
      ? `Finish ${selectedPlan.name} + ${Math.max(stepGoal - stepsToday, 0).toLocaleString()} more steps`
      : `${sets.length - completedSets} sets left + ${Math.max(stepGoal - stepsToday, 0).toLocaleString()} more steps`;
  const coachTip =
    waterToday < 1500
      ? "Your hydration is low today. Drink 500ml before training to improve performance."
      : stepsToday < stepGoal * 0.5
        ? "Your movement is behind pace. Take a 10 minute walk after your next meal."
        : completedSets === 0
          ? `Start ${selectedPlan.name} now while your activity window is fresh.`
          : "Good momentum. Finish the next set, then take a controlled rest.";
  const selectExerciseById = useCallback(
    (exerciseId: string) => onSelectExercise(exercises.findIndex((item) => item.id === exerciseId)),
    [onSelectExercise]
  );
  const renderWarmupExercise = useCallback(
    ({ item }: { item: Exercise }) => <ExerciseListRow exercise={item} onPress={selectExerciseById} />,
    [selectExerciseById]
  );
  const keyExercise = useCallback((exercise: Exercise) => exercise.id, []);

  return (
    <FlatList
      data={upNext}
      keyExtractor={keyExercise}
      renderItem={renderWarmupExercise}
      style={styles.scroll}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
      initialNumToRender={4}
      maxToRenderPerBatch={4}
      windowSize={5}
      ListHeaderComponent={
        <>
      <DailyMissionCard
        mission={missionText}
        score={dailyHealthScore}
        stepsToday={stepsToday}
        stepGoal={stepGoal}
        waterToday={waterToday}
        workoutStatus={workoutStatus}
      />

      <NextBestActionCard
        onLogMeal={onOpenNutrition}
        onStartWorkout={onToggleRunning}
        selectedPlan={selectedPlan}
        workoutRunning={workoutRunning}
      />

      <FeaturedWorkoutCard
        exercise={currentExercise}
        calories={calories}
        minutes={45}
        workoutRunning={workoutRunning}
        onToggleRunning={onToggleRunning}
      />

      <View style={styles.sectionHeaderRow}>
        <Text style={styles.sectionTitle}>Health Metrics</Text>
        <TouchableOpacity activeOpacity={0.82} onPress={onOpenDetails}>
          <Text style={styles.viewAllText}>See All</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.healthMetricsRow}>
        <HealthMetricCard
          icon="footsteps-outline"
          label="Steps"
          value={stepsToday.toLocaleString()}
          unit="steps"
          bars={[0.35, 0.6, 0.45, 0.8, 0.55, 1, 0.7]}
        />
        <HealthMetricCard
          icon="flame-outline"
          label="Calories"
          value={`${calories}`}
          unit="kcal"
          bars={[0.5, 0.4, 0.7, 0.55, 0.9, 0.65, 1]}
        />
      </View>

      <View style={styles.liveSessionPanel}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionLabel}>Live Session</Text>
          <Text style={styles.liveSessionStatus}>{workoutRunning ? "Running" : "Ready"}</Text>
        </View>
        <View style={styles.sessionMetricsGrid}>
          <MetricTile label="Workout time" value={formatWorkoutTime(workoutSeconds)} color={colors.text} />
          <MetricTile label="Intensity" value={intensity.toFixed(1)} color={colors.lime} />
          <MetricTile label="Calories" value={`${calories}`} color={colors.lime} />
          <MetricTile label="Readiness" value={`${readinessScore}%`} color={colors.lime} />
        </View>
        <View style={styles.currentSetCard}>
          <Image source={currentExercise.image} style={styles.currentSetImage} />
          <View style={styles.currentSetCopy}>
            <Text style={styles.greenEyebrow}>Current Exercise</Text>
            <Text style={styles.currentSetTitle}>{currentExercise.name}</Text>
            <Text style={styles.currentSetMeta}>
              Set {Math.min(completedSets + 1, sets.length)} of {sets.length} • {nextSet.reps} reps × {nextSet.weight}kg
            </Text>
            <Text style={styles.currentSetMeta}>Rest timer: {formatTime(restSeconds)}</Text>
          </View>
        </View>
        <View style={styles.sessionActions}>
          <TouchableOpacity activeOpacity={0.86} style={styles.primaryCtaButton} onPress={() => onToggleSet(nextSet.id)}>
            <Text style={styles.primaryCtaText}>Complete Set</Text>
          </TouchableOpacity>
          <TouchableOpacity activeOpacity={0.82} style={styles.secondaryCtaButton} onPress={() => setRestSeconds(90)}>
            <Text style={styles.secondaryCtaText}>Start Rest</Text>
          </TouchableOpacity>
          <TouchableOpacity activeOpacity={0.82} style={styles.secondaryCtaButton} onPress={() => setRestSeconds(0)}>
            <Text style={styles.secondaryCtaText}>Skip</Text>
          </TouchableOpacity>
          <TouchableOpacity activeOpacity={0.82} style={styles.finishWorkoutButton} onPress={onFinishWorkout}>
            <Ionicons name="flag" size={17} color={colors.black} />
            <Text style={styles.finishWorkoutText}>Finish</Text>
          </TouchableOpacity>
        </View>
      </View>

      <OverloadRecommendationCard exercise={currentExercise} recommendation={overloadRecommendation} />

      <View style={styles.sectionPanel}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionLabel}>Dynamic Warmup</Text>
          <TouchableOpacity activeOpacity={0.82} style={styles.viewAllButton}>
            <Text style={styles.viewAllText}>See All</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.lime} />
          </TouchableOpacity>
        </View>
      </View>
        </>
      }
      ListFooterComponent={
        <>
      <TouchableOpacity
        activeOpacity={0.86}
        style={styles.aiCoachCard}
        onPress={() => setTipIndex((tipIndex + 1) % motivationTips.length)}
      >
        <View style={styles.tipIconBox}>
          <Ionicons name="sparkles-outline" size={20} color={colors.lime} />
        </View>
        <View style={styles.tipCopy}>
          <Text style={styles.tipTitle}>AI Coach</Text>
          <Text style={styles.tipBody}>{coachTip}</Text>
        </View>
      </TouchableOpacity>

      <TodayActivityCard
        activeMinutes={activeMinutes}
        calories={calories}
        distanceKm={distanceKm}
        setStepGoal={setStepGoal}
        stepGoal={stepGoal}
        stepStatus={stepStatus}
        stepsToday={stepsToday}
      />
        </>
      }
    />
  );
}

function OverloadRecommendationCard({
  exercise,
  recommendation
}: {
  exercise: Exercise;
  recommendation: OverloadRecommendation;
}) {
  return (
    <View style={styles.overloadCard}>
      <View style={styles.sectionHeader}>
        <View>
          <Text style={styles.greenEyebrow}>Progressive Overload</Text>
          <Text style={styles.overloadTitle}>{exercise.name}</Text>
        </View>
        <Ionicons name="trending-up" size={24} color={colors.lime} />
      </View>
      <View style={styles.recommendationCallout}>
        <Text style={styles.recommendationStatus}>{recommendation.status}</Text>
        <Text style={styles.recommendationNext}>{recommendation.nextTime}</Text>
      </View>
      <View style={styles.planStatGrid}>
        <MiniStat label="Last time" value={recommendation.lastTime} />
        <MiniStat label="Today" value={recommendation.today} />
      </View>
    </View>
  );
}

function InfoLine({ icon, label }: { icon: IconName; label: string }) {
  return (
    <View style={styles.infoLine}>
      <Ionicons name={icon} size={18} color={colors.muted} />
      <Text style={styles.infoText}>{label}</Text>
    </View>
  );
}

function StepCounterCard({
  stepGoal,
  stepStatus,
  stepsToday,
  setStepGoal
}: {
  stepGoal: number;
  stepStatus: StepStatus;
  stepsToday: number;
  setStepGoal: (goal: number) => void;
}) {
  const progress = stepGoal > 0 ? stepsToday / stepGoal : 0;

  return (
    <View style={styles.stepCard}>
      <View style={styles.stepTopRow}>
        <View>
          <Text style={styles.greenEyebrow}>Live Steps</Text>
          <Text style={styles.stepCount}>{stepsToday.toLocaleString()}</Text>
        </View>
        <View style={[styles.stepStatusPill, stepStatus !== "Live" && styles.stepStatusPillMuted]}>
          <View style={[styles.stepStatusDot, stepStatus !== "Live" && styles.stepStatusDotMuted]} />
          <Text style={styles.stepStatusText}>{stepStatus}</Text>
        </View>
      </View>
      <ProgressBar value={progress} color={colors.lime} />
      <View style={styles.stepGoalRow}>
        <Text style={styles.stepGoalText}>{Math.round(progress * 100)}% of {stepGoal.toLocaleString()} step goal</Text>
        <View style={styles.stepGoalControls}>
          <TouchableOpacity
            activeOpacity={0.84}
            style={styles.stepGoalButton}
            onPress={() => setStepGoal(Math.max(1000, stepGoal - 1000))}
          >
            <Ionicons name="remove" size={18} color={colors.text} />
          </TouchableOpacity>
          <TouchableOpacity
            activeOpacity={0.84}
            style={styles.stepGoalButton}
            onPress={() => setStepGoal(stepGoal + 1000)}
          >
            <Ionicons name="add" size={18} color={colors.text} />
          </TouchableOpacity>
        </View>
      </View>
      {stepStatus !== "Live" ? (
        <Text style={styles.stepHelpText}>
          Real-time step tracking works on supported iOS and Android devices after motion permission is granted.
        </Text>
      ) : null}
    </View>
  );
}

function SetTable({
  sets,
  onAdjustSet,
  onToggleSet
}: {
  sets: WorkoutSet[];
  onAdjustSet: (id: number, field: "reps" | "weight", amount: number) => void;
  onToggleSet: (id: number) => void;
}) {
  return (
    <View style={styles.setTable}>
      <View style={[styles.setRow, styles.setHeaderRow]}>
        <Text style={styles.setHeaderText}>Set</Text>
        <Text style={styles.setHeaderText}>Status</Text>
        <Text style={styles.setHeaderText}>Reps</Text>
        <Text style={[styles.setHeaderText, styles.weightHeader]}>Weight (kg)</Text>
        <Text style={styles.setHeaderText}>RPE</Text>
      </View>
      {sets.map((set) => (
        <View key={set.id} style={[styles.setRow, set.id === 3 && styles.activeSetRow]}>
          <Text style={styles.setNumber}>{set.id}</Text>
          <TouchableOpacity activeOpacity={0.82} onPress={() => onToggleSet(set.id)} style={styles.statusCell}>
            <Ionicons
              name={set.done ? "checkmark-circle" : "ellipse-outline"}
              size={31}
              color={set.done || set.id === 3 ? colors.lime : colors.muted}
            />
          </TouchableOpacity>
          <View style={styles.repsControl}>
            <TouchableOpacity onPress={() => onAdjustSet(set.id, "reps", -1)} style={styles.miniAdjustButton}>
              <Ionicons name="remove" size={18} color={colors.text} />
            </TouchableOpacity>
            <Text style={[styles.setValue, set.id === 3 && styles.activeSetValue]}>{set.reps}</Text>
            <TouchableOpacity onPress={() => onAdjustSet(set.id, "reps", 1)} style={styles.miniAdjustButton}>
              <Ionicons name="add" size={18} color={colors.text} />
            </TouchableOpacity>
          </View>
          <View style={[styles.weightControl, set.id === 3 && styles.weightControlActive]}>
            <TouchableOpacity onPress={() => onAdjustSet(set.id, "weight", -2.5)} style={styles.adjustButton}>
              <Ionicons name="remove" size={22} color={colors.text} />
            </TouchableOpacity>
            <Text style={[styles.setValue, set.id === 3 && styles.activeSetValue]}>{set.weight}</Text>
            <TouchableOpacity onPress={() => onAdjustSet(set.id, "weight", 2.5)} style={styles.adjustButton}>
              <Ionicons name="add" size={22} color={colors.text} />
            </TouchableOpacity>
          </View>
          <Text style={[styles.setValue, set.rpe === 9 && styles.orangeText]}>{set.rpe ?? "-"}</Text>
        </View>
      ))}
    </View>
  );
}

function PlansTab({
  selectedPlan,
  selectedPlanData,
  onSelectPlan
}: {
  selectedPlan: PlanId;
  selectedPlanData: TrainingPlan;
  onSelectPlan: (id: PlanId) => void;
}) {
  return (
    <View>
      <Text style={styles.eyebrow}>Training Plans</Text>
      <Text style={styles.pageTitle}>Choose Your Cycle</Text>
      <Text style={styles.tabLead}>Select the program that controls today's workout, class recommendations, and volume targets.</Text>
      {plans.map((plan) => (
        <TouchableOpacity
          key={plan.id}
          activeOpacity={0.86}
          onPress={() => onSelectPlan(plan.id)}
          style={[styles.planCard, selectedPlan === plan.id && styles.planCardActive]}
        >
          <View style={styles.planTopline}>
            <View>
              <Text style={[styles.planName, selectedPlan === plan.id && styles.planNameActive]}>{plan.name}</Text>
              <Text style={[styles.planMeta, selectedPlan === plan.id && styles.planTextActive]}>{plan.phase} • {plan.days}</Text>
            </View>
            <Ionicons
              name={selectedPlan === plan.id ? "checkmark-circle" : "ellipse-outline"}
              size={30}
              color={selectedPlan === plan.id ? plan.accent : colors.muted}
            />
          </View>
          <Text style={[styles.planEmphasis, selectedPlan === plan.id && styles.planTextActive]}>{plan.emphasis}</Text>
          <ProgressBar value={plan.progress} color={plan.accent} />
        </TouchableOpacity>
      ))}
      <View style={styles.sectionPanel}>
        <Text style={styles.sectionLabel}>Selected Plan</Text>
        <Text style={styles.planDetailTitle}>{selectedPlanData.name}</Text>
        <View style={styles.planStatGrid}>
          <MiniStat label="Weekly load" value="14,850 kg" />
          <MiniStat label="Next deload" value="9 days" />
          <MiniStat label="PR target" value="+2.5 kg" />
        </View>
      </View>
    </View>
  );
}

const WorkoutHistoryCard = memo(function WorkoutHistoryCard({ entry }: { entry: WorkoutHistoryEntry }) {
  return (
    <View style={styles.historyCard}>
      <View style={styles.historyTopline}>
        <Text style={styles.historyTitle}>{entry.workoutName} - {entry.date}</Text>
        <Text style={styles.historyPr}>{entry.prs} PRs</Text>
      </View>
      <Text style={styles.historyMeta}>
        {formatDuration(entry.duration)} - {entry.totalSets} sets - {entry.totalVolume.toLocaleString()}kg volume - {entry.calories} kcal
      </Text>
      <Text style={styles.historySubMeta}>
        {entry.exercisesCompleted} exercises - Avg RPE {entry.averageRpe || "-"} - {entry.muscleGroups.join(", ")}
      </Text>
    </View>
  );
});

function ProgressTab({
  activeBadges,
  completedSets,
  dailyHealthScore,
  nutrition,
  selectedPlan,
  stepGoal,
  stepsToday,
  weightToday,
  workoutHistory
}: {
  activeBadges: {
    stepChamp: boolean;
    ironAthlete: boolean;
    hydroHero: boolean;
    sleepTitan: boolean;
    streakStarter: boolean;
  };
  completedSets: number;
  dailyHealthScore: number;
  nutrition: { caloriesTotal: number; proteinTotal: number };
  selectedPlan: TrainingPlan;
  stepGoal: number;
  stepsToday: number;
  weightToday: number;
  workoutHistory: WorkoutHistoryEntry[];
}) {
  const badgeCount = Object.values(activeBadges).filter(Boolean).length;
  const renderHistoryEntry = useCallback(
    ({ item }: { item: WorkoutHistoryEntry }) => <WorkoutHistoryCard entry={item} />,
    []
  );
  const keyHistoryEntry = useCallback((entry: WorkoutHistoryEntry) => entry.id, []);

  return (
    <FlatList
      data={workoutHistory}
      keyExtractor={keyHistoryEntry}
      renderItem={renderHistoryEntry}
      style={styles.scroll}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
      initialNumToRender={5}
      maxToRenderPerBatch={5}
      windowSize={5}
      ListHeaderComponent={
        <>
      <Text style={styles.eyebrow}>Progress</Text>
      <Text style={styles.pageTitle}>Improve Daily</Text>
      <Text style={styles.tabLead}>Track the proof that your plan, workouts, nutrition, and recovery are moving.</Text>

      <View style={styles.progressHeroCard}>
        <View>
          <Text style={[styles.sectionLabel, styles.sectionLabelInk]}>Weekly Score</Text>
          <Text style={styles.progressHeroValue}>{dailyHealthScore}%</Text>
          <Text style={styles.progressHeroMeta}>{selectedPlan.name} • {completedSets} sets logged</Text>
        </View>
        <View style={styles.progressSparkline}>
          {[18, 28, 24, 44, 38, 56, Math.max(12, dailyHealthScore)].map((height, index) => (
            <View key={index} style={[styles.sparkBar, { height }]} />
          ))}
        </View>
      </View>

      <View style={styles.sectionPanel}>
        <Text style={styles.sectionLabel}>Weight Trend</Text>
        <Text style={styles.planDetailTitle}>{weightToday.toFixed(1)} kg</Text>
        <View style={styles.weightGraph}>
          {[72, 78, 68, 82, 75, 88, 84].map((height, index) => (
            <View key={index} style={[styles.weightPoint, { height }]} />
          ))}
        </View>
      </View>

      <View style={styles.sectionPanel}>
        <Text style={styles.sectionLabel}>Strength PRs</Text>
        <View style={styles.planStatGrid}>
          <MiniStat label="Bench press" value="87.5 kg" />
          <MiniStat label="Squat" value="--" />
          <MiniStat label="Deadlift" value="--" />
          <MiniStat label="Logged sets" value={`${completedSets}`} />
        </View>
      </View>

      <View style={styles.sectionPanel}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionLabel}>Workout History</Text>
          <Text style={styles.liveSessionStatus}>{workoutHistory.length} saved</Text>
        </View>
      </View>
        </>
      }
      ListEmptyComponent={
        <EmptyState
          icon="time-outline"
          title="No completed workouts yet"
          body="Finish a workout to save date, duration, volume, calories, RPE, and PRs here."
        />
      }
      ListFooterComponent={
        <>
      <View style={styles.sectionPanel}>
        <Text style={styles.sectionLabel}>Body Measurements</Text>
        <View style={styles.planStatGrid}>
          <MiniStat label="Weight" value={`${weightToday.toFixed(1)} kg`} />
          <MiniStat label="Steps" value={`${stepsToday.toLocaleString()} / ${stepGoal.toLocaleString()}`} />
          <MiniStat label="Protein" value={`${nutrition.proteinTotal}g`} />
          <MiniStat label="Badges" value={`${badgeCount}/5`} />
        </View>
      </View>

      <View style={styles.sectionPanel}>
        <Text style={styles.sectionLabel}>Progress Photos</Text>
        <View style={styles.photoSlots}>
          {["Front", "Side", "Back"].map((label) => (
            <View key={label} style={styles.photoSlot}>
              <Ionicons name="camera-outline" size={24} color={colors.muted} />
              <Text style={styles.photoSlotText}>{label}</Text>
            </View>
          ))}
        </View>
      </View>

      <View style={styles.sectionPanel}>
        <Text style={styles.sectionLabel}>Muscle Group Balance</Text>
        {[
          ["Chest", 0.72],
          ["Shoulders", 0.52],
          ["Triceps", 0.44],
          ["Legs", 0.18]
        ].map(([label, value]) => (
          <View key={String(label)} style={styles.balanceRow}>
            <Text style={styles.balanceLabel}>{label}</Text>
            <View style={styles.balanceTrack}>
              <View style={[styles.balanceFill, { width: `${Number(value) * 100}%` }]} />
            </View>
          </View>
        ))}
      </View>
        </>
      }
    />
  );
}

function ClassesTab({
  classCoach,
  className,
  classTime,
  classes,
  onAddClass,
  onToggleBooking,
  setClassCoach,
  setClassName,
  setClassTime
}: {
  classCoach: string;
  className: string;
  classTime: string;
  classes: ClassSession[];
  onAddClass: () => void;
  onToggleBooking: (id: string) => void;
  setClassCoach: (value: string) => void;
  setClassName: (value: string) => void;
  setClassTime: (value: string) => void;
}) {
  return (
    <View>
      <Text style={styles.eyebrow}>Class Booking</Text>
      <Text style={styles.pageTitle}>Reserve a Spot</Text>
      <Text style={styles.tabLead}>Create real classes as they appear on your gym schedule, then book or unbook them.</Text>
      
      <View style={styles.classPresetsContainer}>
        <Text style={styles.classPresetsHeading}>Import Gym Schedule Templates</Text>
        <View style={styles.classPresetsRow}>
          {[
            { name: "CrossFit WOD", coach: "Sarah", time: "06:00 AM" },
            { name: "Spin & Cycle", coach: "David", time: "05:30 PM" },
            { name: "Power Yoga Flow", coach: "Elena", time: "07:00 PM" }
          ].map((preset) => (
            <TouchableOpacity
              key={preset.name}
              activeOpacity={0.84}
              style={styles.classPresetCard}
              onPress={() => {
                setClassName(preset.name);
                setClassCoach(preset.coach);
                setClassTime(preset.time);
              }}
            >
              <Text style={styles.classPresetName}>{preset.name}</Text>
              <Text style={styles.classPresetMeta}>{preset.time} • Coach {preset.coach}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <View style={styles.logPanel}>
        <TextInput
          placeholder="Class name"
          placeholderTextColor={colors.muted}
          value={className}
          onChangeText={setClassName}
          style={styles.input}
        />
        <View style={styles.inputRow}>
          <TextInput
            placeholder="Time"
            placeholderTextColor={colors.muted}
            value={classTime}
            onChangeText={setClassTime}
            style={[styles.input, styles.halfInput]}
          />
          <TextInput
            placeholder="Coach"
            placeholderTextColor={colors.muted}
            value={classCoach}
            onChangeText={setClassCoach}
            style={[styles.input, styles.halfInput]}
          />
        </View>
        <TouchableOpacity activeOpacity={0.86} style={styles.primaryButton} onPress={onAddClass}>
          <Ionicons name="add" size={21} color={colors.black} />
          <Text style={styles.primaryButtonText}>Add Class</Text>
        </TouchableOpacity>
      </View>
      {classes.length === 0 ? (
        <EmptyState
          icon="calendar-clear-outline"
          title="No classes yet"
          body="Add a class above to start building your real booking list."
        />
      ) : null}
      {classes.map((session) => (
        <View key={session.id} style={styles.classCard}>
          <View style={styles.classIcon}>
            <Ionicons name={session.icon} size={27} color={colors.lime} />
          </View>
          <View style={styles.classCopy}>
            <Text style={styles.className}>{session.name}</Text>
            <Text style={styles.classMeta}>{session.time} • Coach {session.coach}</Text>
            <Text style={styles.classSpots}>{session.capacity} spots left</Text>
          </View>
          <TouchableOpacity
            activeOpacity={0.86}
            onPress={() => onToggleBooking(session.id)}
            style={[styles.bookButton, session.booked && styles.bookButtonActive]}
          >
            <Text style={[styles.bookText, session.booked && styles.bookTextActive]}>
              {session.booked ? "Booked" : "Book"}
            </Text>
          </TouchableOpacity>
        </View>
      ))}
    </View>
  );
}

function NutritionTab({
  foodCatalog,
  mealCalories,
  mealProtein,
  mealTitle,
  meals,
  nutrition,
  onAddMeal,
  onAddFoodFromScanner,
  selectedMeal,
  setMealCalories,
  setMealProtein,
  setMealTitle,
  setSelectedMeal,
  waterToday,
  setWaterToday
}: {
  foodCatalog: FoodCatalogItem[];
  mealCalories: string;
  mealProtein: string;
  mealTitle: string;
  meals: MealEntry[];
  nutrition: { caloriesTotal: number; proteinTotal: number };
  onAddMeal: () => void;
  onAddFoodFromScanner: (draft: FoodDraft) => void;
  selectedMeal: MealType;
  setMealCalories: (value: string) => void;
  setMealProtein: (value: string) => void;
  setMealTitle: (value: string) => void;
  setSelectedMeal: (value: MealType) => void;
  waterToday: number;
  setWaterToday: React.Dispatch<React.SetStateAction<number>>;
}) {
  const [scannerOpen, setScannerOpen] = useState(false);

  return (
    <View>
      <Text style={styles.eyebrow}>Nutrition</Text>
      <Text style={styles.pageTitle}>Fuel the Session</Text>
      
      <View style={styles.nutritionHero}>
        <MiniStat label="Calories" value={`${nutrition.caloriesTotal} / 2400`} />
        <MiniStat label="Protein" value={`${nutrition.proteinTotal}g`} />
        <ProgressBar value={nutrition.caloriesTotal / 2400} color={colors.lime} />
      </View>

      {/* Hydration Tracker */}
      <View style={styles.hydrationCard}>
        <View style={styles.hydrationHeader}>
          <View style={styles.hydrationHeaderTitle}>
            <Ionicons name="water" size={24} color={colors.blue} />
            <Text style={styles.hydrationTitle}>Hydration</Text>
          </View>
          <Text style={styles.hydrationTarget}>
            {waterToday} / 2000 ml
          </Text>
        </View>
        <ProgressBar value={waterToday / 2000} color={colors.blue} />
        <View style={styles.waterControls}>
          <TouchableOpacity
            activeOpacity={0.84}
            style={[styles.waterButton, styles.waterButton250]}
            onPress={() => setWaterToday((w) => w + 250)}
          >
            <Ionicons name="water-outline" size={18} color={colors.white} />
            <Text style={styles.waterButtonText}>+250ml</Text>
          </TouchableOpacity>
          <TouchableOpacity
            activeOpacity={0.84}
            style={[styles.waterButton, styles.waterButton500]}
            onPress={() => setWaterToday((w) => w + 500)}
          >
            <Ionicons name="water" size={18} color={colors.white} />
            <Text style={styles.waterButtonText}>+500ml</Text>
          </TouchableOpacity>
          <TouchableOpacity
            activeOpacity={0.84}
            style={styles.waterResetButton}
            onPress={() => setWaterToday(0)}
          >
            <Ionicons name="refresh-outline" size={18} color={colors.muted} />
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.mealTypeRow}>
        {(["Breakfast", "Lunch", "Dinner", "Snack"] as MealType[]).map((meal) => (
          <Pill key={meal} label={meal} active={meal === selectedMeal} onPress={() => setSelectedMeal(meal)} />
        ))}
      </View>
      
      <TouchableOpacity activeOpacity={0.86} style={styles.scannerButton} onPress={() => setScannerOpen(true)}>
        <View style={styles.scannerIconBox}>
          <Ionicons name="scan-outline" size={27} color={colors.lime} />
        </View>
        <View style={styles.scannerButtonCopy}>
          <Text style={styles.scannerButtonTitle}>Calorie Scanner</Text>
          <Text style={styles.scannerButtonMeta}>Barcode or QR • local only</Text>
        </View>
        <Ionicons name="chevron-forward" size={22} color={colors.text} />
      </TouchableOpacity>

      {/* Quick Add Presets Grid */}
      <View style={styles.presetsContainer}>
        <Text style={styles.presetHeading}>Quick Add Presets</Text>
        <View style={styles.presetsGrid}>
          {[
            { title: "🥛 Whey Protein Shake", calories: 220, protein: 30 },
            { title: "🍗 Grilled Chicken & Rice", calories: 550, protein: 45 },
            { title: "🥣 Steel Cut Oatmeal", calories: 320, protein: 11 },
            { title: "🍳 Eggs & Toast", calories: 380, protein: 22 },
            { title: "🍌 Banana & Peanut Butter", calories: 260, protein: 7 },
            { title: "🥗 Salmon Quinoa Bowl", calories: 600, protein: 38 }
          ].map((item) => (
            <TouchableOpacity
              key={item.title}
              activeOpacity={0.84}
              style={styles.presetItem}
              onPress={() => {
                onAddFoodFromScanner({
                  title: item.title,
                  calories: item.calories,
                  protein: item.protein
                });
              }}
            >
              <Text style={styles.presetItemTitle} numberOfLines={1}>
                {item.title}
              </Text>
              <Text style={styles.presetItemMeta}>
                {item.calories} kcal • {item.protein}g protein
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <View style={styles.logPanel}>
        <TextInput
          placeholder="Meal name"
          placeholderTextColor={colors.muted}
          value={mealTitle}
          onChangeText={setMealTitle}
          style={styles.input}
        />
        <View style={styles.inputRow}>
          <TextInput
            keyboardType="numeric"
            placeholder="Calories"
            placeholderTextColor={colors.muted}
            value={mealCalories}
            onChangeText={setMealCalories}
            style={[styles.input, styles.halfInput]}
          />
          <TextInput
            keyboardType="numeric"
            placeholder="Protein"
            placeholderTextColor={colors.muted}
            value={mealProtein}
            onChangeText={setMealProtein}
            style={[styles.input, styles.halfInput]}
          />
        </View>
        <TouchableOpacity activeOpacity={0.86} style={styles.primaryButton} onPress={onAddMeal}>
          <Ionicons name="add" size={21} color={colors.black} />
          <Text style={styles.primaryButtonText}>Add Meal</Text>
        </TouchableOpacity>
      </View>
      
      <View style={styles.sectionPanel}>
        <Text style={styles.sectionLabel}>Today</Text>
        {meals.length === 0 ? (
          <EmptyState
            icon="restaurant-outline"
            title="No meals logged"
            body="Use the logger above and this section will become your real nutrition history."
          />
        ) : null}
        {meals.map((meal) => (
          <View key={meal.id} style={styles.mealRow}>
            <View>
              <Text style={styles.mealTitle}>{meal.title}</Text>
              <Text style={styles.mealMeta}>
                {meal.meal} • {meal.protein}g protein{meal.source === "scanner" ? " • scanned" : ""}
              </Text>
            </View>
            <Text style={styles.mealCalories}>{meal.calories}</Text>
          </View>
        ))}
      </View>
      
      <CalorieScannerModal
        catalog={foodCatalog}
        selectedMeal={selectedMeal}
        visible={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onLogFood={(draft) => {
          onAddFoodFromScanner(draft);
          setScannerOpen(false);
        }}
      />
    </View>
  );
}

function CalorieScannerModal({
  catalog,
  selectedMeal,
  visible,
  onClose,
  onLogFood
}: {
  catalog: FoodCatalogItem[];
  selectedMeal: MealType;
  visible: boolean;
  onClose: () => void;
  onLogFood: (draft: FoodDraft) => void;
}) {
  const [permission, requestPermission] = useCameraPermissions();
  const [scannerArmed, setScannerArmed] = useState(true);
  const [barcode, setBarcode] = useState("");
  const [title, setTitle] = useState("");
  const [calories, setCalories] = useState("");
  const [protein, setProtein] = useState("");

  const applyDraft = (draft: FoodDraft) => {
    setBarcode(draft.barcode ?? "");
    setTitle(draft.title);
    setCalories(draft.calories ? String(Math.round(draft.calories)) : "");
    setProtein(draft.protein ? String(Math.round(draft.protein)) : "");
  };

  const handleBarcodeScanned = (result: BarcodeScanningResult) => {
    if (!scannerArmed) {
      return;
    }
    setScannerArmed(false);
    applyDraft(parseFoodPayload(result.data, catalog));
  };

  const handleManualLookup = () => {
    if (!barcode.trim()) {
      return;
    }
    applyDraft(parseFoodPayload(barcode.trim(), catalog));
    setScannerArmed(false);
  };

  const logFood = () => {
    const caloriesValue = Number(calories);
    const proteinValue = Number(protein);
    if (!title.trim() || Number.isNaN(caloriesValue) || Number.isNaN(proteinValue)) {
      return;
    }
    onLogFood({
      title: title.trim(),
      calories: caloriesValue,
      protein: proteinValue,
      barcode: barcode.trim() || undefined
    });
    setScannerArmed(true);
    setBarcode("");
    setTitle("");
    setCalories("");
    setProtein("");
  };

  const resetScan = () => {
    setScannerArmed(true);
    setBarcode("");
    setTitle("");
    setCalories("");
    setProtein("");
  };

  return (
    <Modal animationType="slide" transparent visible={visible} onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <View style={styles.scannerSheet}>
          <View style={styles.modalHandle} />
          <View style={styles.scannerHeader}>
            <View>
              <Text style={styles.greenEyebrow}>{selectedMeal}</Text>
              <Text style={styles.modalTitle}>Calorie Scanner</Text>
            </View>
            <TouchableOpacity activeOpacity={0.84} style={styles.scannerCloseButton} onPress={onClose}>
              <Ionicons name="close" size={24} color={colors.text} />
            </TouchableOpacity>
          </View>

          <View style={styles.cameraShell}>
            {permission?.granted ? (
              <CameraView
                style={styles.cameraPreview}
                facing="back"
                barcodeScannerSettings={{ barcodeTypes }}
                onBarcodeScanned={scannerArmed ? handleBarcodeScanned : undefined}
              >
                <View style={styles.scanFrame}>
                  <View style={styles.scanCornerTopLeft} />
                  <View style={styles.scanCornerTopRight} />
                  <View style={styles.scanCornerBottomLeft} />
                  <View style={styles.scanCornerBottomRight} />
                </View>
              </CameraView>
            ) : (
              <View style={styles.cameraPermissionPanel}>
                <Ionicons name="camera-outline" size={36} color={colors.lime} />
                <Text style={styles.emptyTitle}>Camera permission needed</Text>
                <TouchableOpacity activeOpacity={0.86} style={styles.primaryButton} onPress={requestPermission}>
                  <Text style={styles.primaryButtonText}>Enable Camera</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>

          <View style={styles.scanActions}>
            <TouchableOpacity activeOpacity={0.86} style={styles.secondaryButton} onPress={resetScan}>
              <Ionicons name="scan-outline" size={19} color={colors.text} />
              <Text style={styles.secondaryButtonText}>{scannerArmed ? "Scanning" : "Scan Again"}</Text>
            </TouchableOpacity>
            <TouchableOpacity activeOpacity={0.86} style={styles.secondaryButton} onPress={handleManualLookup}>
              <Ionicons name="barcode-outline" size={19} color={colors.text} />
              <Text style={styles.secondaryButtonText}>Lookup</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.logPanel}>
            <TextInput
              placeholder="Barcode or QR data"
              placeholderTextColor={colors.muted}
              value={barcode}
              onChangeText={setBarcode}
              style={styles.input}
            />
            <TextInput
              placeholder="Food name"
              placeholderTextColor={colors.muted}
              value={title}
              onChangeText={setTitle}
              style={styles.input}
            />
            <View style={styles.inputRow}>
              <TextInput
                keyboardType="numeric"
                placeholder="Calories"
                placeholderTextColor={colors.muted}
                value={calories}
                onChangeText={setCalories}
                style={[styles.input, styles.halfInput]}
              />
              <TextInput
                keyboardType="numeric"
                placeholder="Protein"
                placeholderTextColor={colors.muted}
                value={protein}
                onChangeText={setProtein}
                style={[styles.input, styles.halfInput]}
              />
            </View>
            <TouchableOpacity activeOpacity={0.86} style={styles.primaryButton} onPress={logFood}>
              <Ionicons name="checkmark" size={21} color={colors.black} />
              <Text style={styles.primaryButtonText}>Log Scanned Food</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const TrainExerciseListRow = memo(function TrainExerciseListRow({
  exercise,
  onPress
}: {
  exercise: Exercise;
  onPress: (exerciseId: string) => void;
}) {
  return (
    <TouchableOpacity
      activeOpacity={0.86}
      style={styles.trainListRow}
      onPress={() => onPress(exercise.id)}
    >
      <Image source={exercise.image} style={styles.trainListThumb} />
      <View style={styles.exerciseRowCopy}>
        <View style={styles.exerciseRowHead}>
          <Text style={styles.exerciseRowTitle} numberOfLines={1}>{exercise.name}</Text>
          <View style={styles.rowTag}>
            <Text style={styles.rowTagText}>{exercise.tag}</Text>
          </View>
        </View>
        <View style={styles.exerciseMetaRow}>
          <Ionicons name="barbell-outline" size={14} color={colors.muted} />
          <Text style={styles.exerciseRowMeta}>{exercise.primary}</Text>
          <Ionicons name="repeat-outline" size={14} color={colors.muted} style={styles.exerciseMetaGap} />
          <Text style={styles.exerciseRowMeta}>{exercise.prescription}</Text>
        </View>
      </View>
    </TouchableOpacity>
  );
});

function WorkoutTrainingTab({
  currentExercise,
  upNext,
  sets,
  workoutRunning,
  onToggleRunning,
  onSelectExercise,
  onBack,
  onOpenDetails
}: {
  currentExercise: Exercise;
  upNext: Exercise[];
  sets: WorkoutSet[];
  workoutRunning: boolean;
  onToggleRunning: () => void;
  onSelectExercise: (index: number) => void;
  onBack: () => void;
  onOpenDetails: () => void;
}) {
  const nextExercise = upNext[0] ?? currentExercise;
  const [group, setGroup] = useState<BodyPart>(currentExercise.group);
  const groupExercises = useMemo(
    () => exercises.filter((exercise) => exercise.group === group && exercise.noEquipment),
    [group]
  );
  const selectExerciseById = useCallback(
    (exerciseId: string) => onSelectExercise(exercises.findIndex((item) => item.id === exerciseId)),
    [onSelectExercise]
  );
  const renderTrainingExercise = useCallback(
    ({ item }: { item: Exercise }) => <TrainExerciseListRow exercise={item} onPress={selectExerciseById} />,
    [selectExerciseById]
  );
  const keyExercise = useCallback((exercise: Exercise) => exercise.id, []);

  return (
    <FlatList
      data={groupExercises}
      keyExtractor={keyExercise}
      renderItem={renderTrainingExercise}
      style={styles.scroll}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
      initialNumToRender={6}
      maxToRenderPerBatch={6}
      windowSize={5}
      ListHeaderComponent={
        <>
      <View style={styles.trainHero}>
        <Image source={currentExercise.image} style={styles.trainHeroImage} />
        <View style={styles.trainHeroShade} />
        <View style={styles.trainTopBar}>
          <TouchableOpacity activeOpacity={0.82} style={styles.trainIconBtn} onPress={onBack}>
            <Ionicons name="chevron-back" size={22} color={colors.text} />
          </TouchableOpacity>
          <TouchableOpacity activeOpacity={0.82} style={styles.trainIconBtn} onPress={onOpenDetails}>
            <Ionicons name="ellipsis-horizontal" size={22} color={colors.text} />
          </TouchableOpacity>
        </View>
        <Text style={styles.trainHeroTitle}>{currentExercise.name}</Text>
      </View>

      <View style={styles.trainStatsRow}>
        <View>
          <Text style={styles.trainBigValue}>{sets.length}</Text>
          <Text style={styles.trainBigLabel}>Sets</Text>
        </View>
        <TouchableOpacity
          activeOpacity={0.86}
          style={styles.trainNext}
          onPress={() => onSelectExercise(exercises.findIndex((item) => item.id === nextExercise.id))}
        >
          <View style={styles.trainNextCopy}>
            <Text style={styles.trainNextLabel}>Next</Text>
            <Text style={styles.trainNextName} numberOfLines={1}>{nextExercise.name}</Text>
          </View>
          <Image source={nextExercise.image} style={styles.trainNextThumb} />
        </TouchableOpacity>
      </View>

      <View style={styles.sectionHeaderRow}>
        <Text style={styles.sectionTitle}>Target Area</Text>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.partChipsRow}
      >
        {bodyParts.map((part) => {
          const active = part === group;
          return (
            <TouchableOpacity
              key={part}
              activeOpacity={0.85}
              style={[styles.partChip, active && styles.partChipActive]}
              onPress={() => setGroup(part)}
            >
              <Text style={[styles.partChipText, active && styles.partChipTextActive]}>{part}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <View style={styles.sectionHeaderRow}>
        <Text style={styles.sectionTitle}>{group} Exercises</Text>
        <Text style={styles.viewAllText}>{groupExercises.length} total</Text>
      </View>
        </>
      }
      ListFooterComponent={
        <>
      <View style={styles.trainStartRow}>
        <TouchableOpacity activeOpacity={0.86} style={styles.trainStartButton} onPress={onToggleRunning}>
          <Ionicons name={workoutRunning ? "pause" : "play"} size={18} color={colors.black} />
          <Text style={styles.trainStartText}>{workoutRunning ? "Pause Workout" : "Start Workout"}</Text>
        </TouchableOpacity>
        <TouchableOpacity activeOpacity={0.82} style={styles.trainMusicButton}>
          <Ionicons name="musical-notes" size={20} color={colors.text} />
        </TouchableOpacity>
      </View>
        </>
      }
    />
  );
}

function ProfileTab({
  bookedCount,
  completedSets,
  nutrition,
  selectedPlan,
  stepGoal,
  stepStatus,
  stepsToday,
  dailyHealthScore,
  activeBadges,
  sleepToday,
  setSleepToday,
  weightToday,
  setWeightToday,
  readiness,
  setReadiness,
  readinessScore,
  backupText,
  setBackupText,
  onExportData,
  onImportBackup,
  onResetLocalData
}: {
  bookedCount: number;
  completedSets: number;
  nutrition: { caloriesTotal: number; proteinTotal: number };
  selectedPlan: TrainingPlan;
  stepGoal: number;
  stepStatus: StepStatus;
  stepsToday: number;
  dailyHealthScore: number;
  activeBadges: {
    stepChamp: boolean;
    ironAthlete: boolean;
    hydroHero: boolean;
    sleepTitan: boolean;
    streakStarter: boolean;
  };
  sleepToday: number;
  setSleepToday: React.Dispatch<React.SetStateAction<number>>;
  weightToday: number;
  setWeightToday: React.Dispatch<React.SetStateAction<number>>;
  readiness: Readiness;
  setReadiness: React.Dispatch<React.SetStateAction<Readiness>>;
  readinessScore: number;
  backupText: string;
  setBackupText: React.Dispatch<React.SetStateAction<string>>;
  onExportData: (format: "json" | "csv") => void;
  onImportBackup: () => void;
  onResetLocalData: () => void;
}) {
  const updateReadiness = (key: keyof Readiness, amount: number) => {
    setReadiness((current) => ({
      ...current,
      [key]: Math.max(1, Math.min(5, current[key] + amount))
    }));
  };

  return (
    <View>
      <Text style={styles.eyebrow}>Profile</Text>
      <Text style={styles.pageTitle}>Athlete Control</Text>
      
      <DailyHealthScoreCard score={dailyHealthScore} />

      <View style={styles.profileHero}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>M</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.profileName}>Athlete</Text>
          <Text style={styles.profileMeta} numberOfLines={2}>
            No fake streaks. Complete real sets, hydrate, and move to build your score.
          </Text>
        </View>
      </View>

      <View style={styles.sectionPanel}>
        <Text style={styles.sectionLabel}>Log Recovery & Metrics</Text>
        <View style={styles.metricsSteppersRow}>
          <View style={styles.stepperContainerWrapper}>
            <Text style={styles.inputLabel}>Sleep Today</Text>
            <View style={styles.stepperContainer}>
              <TouchableOpacity
                activeOpacity={0.82}
                style={styles.stepperButton}
                onPress={() => setSleepToday((s) => Math.max(0, s - 0.5))}
              >
                <Ionicons name="remove" size={16} color={colors.text} />
              </TouchableOpacity>
              <Text style={styles.stepperValue}>{sleepToday} hrs</Text>
              <TouchableOpacity
                activeOpacity={0.82}
                style={styles.stepperButton}
                onPress={() => setSleepToday((s) => s + 0.5)}
              >
                <Ionicons name="add" size={16} color={colors.text} />
              </TouchableOpacity>
            </View>
          </View>
          
          <View style={styles.stepperContainerWrapper}>
            <Text style={styles.inputLabel}>Weight (kg)</Text>
            <View style={styles.stepperContainer}>
              <TouchableOpacity
                activeOpacity={0.82}
                style={styles.stepperButton}
                onPress={() => setWeightToday((w) => Math.max(30, Number((w - 0.5).toFixed(1))))}
              >
                <Ionicons name="remove" size={16} color={colors.text} />
              </TouchableOpacity>
              <Text style={styles.stepperValue}>{weightToday} kg</Text>
              <TouchableOpacity
                activeOpacity={0.82}
                style={styles.stepperButton}
                onPress={() => setWeightToday((w) => Number((w + 0.5).toFixed(1)))}
              >
                <Ionicons name="add" size={16} color={colors.text} />
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </View>

      <View style={styles.planStatGrid}>
        <MiniStat label="Active plan" value={selectedPlan.name} />
        <MiniStat label="Sets done" value={`${completedSets}`} />
        <MiniStat label="Classes" value={`${bookedCount}`} />
        <MiniStat label="Protein" value={`${nutrition.proteinTotal}g`} />
        <MiniStat label="Steps" value={stepsToday.toLocaleString()} />
        <MiniStat label="Sleep" value={`${sleepToday} hrs`} />
      </View>

      <View style={styles.sectionPanel}>
        <View style={styles.readinessHeader}>
          <View>
            <Text style={styles.sectionLabel}>Recovery Readiness</Text>
            <Text style={styles.readinessScore}>{readinessScore}%</Text>
          </View>
          <View style={styles.readinessBadge}>
            <Ionicons name="pulse" size={19} color={colors.lime} />
            <Text style={styles.readinessBadgeText}>Daily</Text>
          </View>
        </View>
        <Text style={styles.readinessAdvice}>{getReadinessAdvice(readinessScore)}</Text>
        <View style={styles.readinessControls}>
          {[
            ["sleep", "Sleep quality"],
            ["soreness", "Soreness"],
            ["energy", "Energy"],
            ["stress", "Stress"],
            ["motivation", "Motivation"]
          ].map(([key, label]) => (
            <ReadinessControl
              key={key}
              label={label}
              value={readiness[key as keyof Readiness]}
              onDecrease={() => updateReadiness(key as keyof Readiness, -1)}
              onIncrease={() => updateReadiness(key as keyof Readiness, 1)}
            />
          ))}
        </View>
      </View>

      <View style={styles.sectionPanel}>
        <Text style={styles.sectionLabel}>Athlete Milestones & Badges</Text>
        <View style={styles.badgesGrid}>
          {[
            {
              id: "streakStarter",
              icon: "flame",
              label: "Streak Starter",
              desc: "Workout running or set checked",
              active: activeBadges.streakStarter,
              color: colors.lime
            },
            {
              id: "ironAthlete",
              icon: "barbell",
              label: "Iron Athlete",
              desc: "All training sets completed",
              active: activeBadges.ironAthlete,
              color: colors.lime
            },
            {
              id: "stepChamp",
              icon: "footsteps",
              label: "Step Champ",
              desc: "Daily steps goal reached",
              active: activeBadges.stepChamp,
              color: colors.lime
            },
            {
              id: "hydroHero",
              icon: "water",
              label: "Hydro Hero",
              desc: "Logged 2,000ml+ hydration",
              active: activeBadges.hydroHero,
              color: colors.blue
            },
            {
              id: "sleepTitan",
              icon: "moon",
              label: "Sleep Titan",
              desc: "Logged 7+ hours night sleep",
              active: activeBadges.sleepTitan,
              color: colors.lime
            }
          ].map((badge) => (
            <View
              key={badge.id}
              style={[
                styles.badgeCard,
                badge.active ? styles.badgeCardActive : styles.badgeCardLocked
              ]}
            >
              <View
                style={[
                  styles.badgeIconCircle,
                  badge.active ? { backgroundColor: badge.color + "22", borderColor: badge.color } : null
                ]}
              >
                <Ionicons
                  name={(badge.active ? badge.icon : `${badge.icon}-outline`) as IconName}
                  size={24}
                  color={badge.active ? badge.color : colors.muted}
                />
              </View>
              <View style={styles.badgeCopy}>
                <Text style={[styles.badgeLabel, badge.active && styles.badgeLabelActive]}>
                  {badge.label}
                </Text>
                <Text style={styles.badgeDesc}>{badge.desc}</Text>
              </View>
              {badge.active ? (
                <Ionicons name="checkmark-circle" size={18} color={colors.lime} />
              ) : (
                <Ionicons name="lock-closed" size={15} color={colors.border} />
              )}
            </View>
          ))}
        </View>
      </View>

      <View style={styles.sectionPanel}>
        <Text style={styles.sectionLabel}>Daily Movement</Text>
        <Text style={styles.planDetailTitle}>{stepsToday.toLocaleString()} steps</Text>
        <ProgressBar value={stepsToday / stepGoal} color={colors.lime} />
        <Text style={styles.stepGoalText}>Goal: {stepGoal.toLocaleString()} steps</Text>
      </View>
      
      <View style={styles.sectionPanel}>
        <Text style={styles.sectionLabel}>Preferences</Text>
        {["Heavy compounds first", "Auto-start rest timer", "High contrast workout mode"].map((item) => (
          <View key={item} style={styles.preferenceRow}>
            <Text style={styles.preferenceText}>{item}</Text>
            <Ionicons name="checkmark-circle" size={23} color={colors.lime} />
          </View>
        ))}
      </View>

      <View style={styles.sectionPanel}>
        <Text style={styles.sectionLabel}>Local Backup & Privacy</Text>
        <Text style={styles.privacyText}>
          Uranium stores these logs on this device. Export a JSON backup before changing phones.
        </Text>
        <View style={styles.backupActions}>
          <TouchableOpacity activeOpacity={0.86} style={styles.secondaryButton} onPress={() => onExportData("json")}>
            <Ionicons name="download-outline" size={18} color={colors.text} />
            <Text style={styles.secondaryButtonText}>Export JSON</Text>
          </TouchableOpacity>
          <TouchableOpacity activeOpacity={0.86} style={styles.secondaryButton} onPress={() => onExportData("csv")}>
            <Ionicons name="document-text-outline" size={18} color={colors.text} />
            <Text style={styles.secondaryButtonText}>Export CSV</Text>
          </TouchableOpacity>
        </View>
        <TextInput
          multiline
          placeholder="Backup JSON appears here. Paste JSON here to import."
          placeholderTextColor={colors.muted}
          value={backupText}
          onChangeText={setBackupText}
          style={[styles.input, styles.backupInput]}
        />
        <View style={styles.backupActions}>
          <TouchableOpacity activeOpacity={0.86} style={styles.primaryButton} onPress={onImportBackup}>
            <Ionicons name="cloud-upload-outline" size={19} color={colors.black} />
            <Text style={styles.primaryButtonText}>Import Backup</Text>
          </TouchableOpacity>
          <TouchableOpacity activeOpacity={0.86} style={styles.resetButton} onPress={onResetLocalData}>
            <Ionicons name="trash-outline" size={18} color={colors.red} />
            <Text style={styles.resetButtonText}>Reset Data</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

function ReadinessControl({
  label,
  value,
  onDecrease,
  onIncrease
}: {
  label: string;
  value: number;
  onDecrease: () => void;
  onIncrease: () => void;
}) {
  return (
    <View style={styles.readinessControl}>
      <View style={styles.readinessControlCopy}>
        <Text style={styles.readinessControlLabel}>{label}</Text>
        <ProgressBar value={value / 5} color={colors.lime} />
      </View>
      <View style={styles.readinessStepper}>
        <TouchableOpacity activeOpacity={0.82} style={styles.stepperButton} onPress={onDecrease}>
          <Ionicons name="remove" size={15} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.stepperValue}>{value}</Text>
        <TouchableOpacity activeOpacity={0.82} style={styles.stepperButton} onPress={onIncrease}>
          <Ionicons name="add" size={15} color={colors.text} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.miniStat}>
      <Text style={styles.miniStatLabel}>{label}</Text>
      <Text style={styles.miniStatValue}>{value}</Text>
    </View>
  );
}

function EmptyState({ icon, title, body }: { icon: IconName; title: string; body: string }) {
  return (
    <View style={styles.emptyState}>
      <Ionicons name={icon} size={28} color={colors.lime} />
      <View style={styles.emptyCopy}>
        <Text style={styles.emptyTitle}>{title}</Text>
        <Text style={styles.emptyBody}>{body}</Text>
      </View>
    </View>
  );
}

function QuickDock({
  calories,
  classItem,
  onBook,
  onOpenClasses,
  onOpenNutrition,
  onOpenPlans,
  selectedPlan,
  stepGoal,
  stepStatus,
  stepsToday,
  dailyHealthScore,
  waterToday
}: {
  calories: number;
  classItem?: ClassSession;
  onBook: () => void;
  onOpenClasses: () => void;
  onOpenNutrition: () => void;
  onOpenPlans: () => void;
  selectedPlan: TrainingPlan;
  stepGoal: number;
  stepStatus: StepStatus;
  stepsToday: number;
  dailyHealthScore: number;
  waterToday: number;
}) {
  return (
    <View style={styles.quickDock}>
      <TouchableOpacity onPress={onOpenPlans} activeOpacity={0.84} style={styles.quickDockItem}>
        <Ionicons name="calendar-outline" size={24} color={colors.lime} />
        <View style={styles.quickCopy}>
          <Text style={styles.quickLabel}>Active Plan & Score</Text>
          <Text style={styles.quickTitle}>{selectedPlan.name} • {dailyHealthScore}% Health Score</Text>
          <ProgressBar value={dailyHealthScore / 100} color={colors.lime} />
        </View>
        <Ionicons name="chevron-forward" size={22} color={colors.text} />
      </TouchableOpacity>
      <View style={styles.quickDivider} />
      <TouchableOpacity onPress={onOpenClasses} activeOpacity={0.84} style={styles.quickDockItem}>
        <Ionicons name="barbell-outline" size={25} color={colors.lime} />
        <View style={styles.quickCopy}>
          <Text style={styles.quickLabel}>Classes</Text>
          <Text style={styles.quickTitle}>{classItem ? classItem.name : "Add your first class"}</Text>
          <Text style={styles.quickMeta}>{classItem ? classItem.time : "No sample bookings"}</Text>
        </View>
        <TouchableOpacity activeOpacity={0.86} style={styles.dockBookButton} onPress={classItem ? onBook : onOpenClasses}>
          <Text style={styles.dockBookText}>{classItem ? (classItem.booked ? "Done" : "Book") : "Add"}</Text>
        </TouchableOpacity>
      </TouchableOpacity>
      <View style={styles.quickDivider} />
      <View style={styles.quickDockItem}>
        <Ionicons name="footsteps-outline" size={24} color={colors.lime} />
        <View style={styles.quickCopy}>
          <Text style={styles.quickLabel}>Daily Steps</Text>
          <Text style={styles.quickTitle}>{stepsToday.toLocaleString()} / {stepGoal.toLocaleString()}</Text>
          <Text style={styles.quickMeta}>{stepStatus}</Text>
        </View>
      </View>
      <View style={styles.quickDivider} />
      <TouchableOpacity onPress={onOpenNutrition} activeOpacity={0.84} style={styles.quickDockItem}>
        <Ionicons name="restaurant-outline" size={24} color={colors.lime} />
        <View style={styles.quickCopy}>
          <Text style={styles.quickLabel}>Nutrition & Hydration</Text>
          <Text style={styles.quickTitle}>{calories} kcal • {waterToday} ml</Text>
          <View style={{ flexDirection: "row", gap: 6, marginTop: 4 }}>
            <View style={{ flex: 1 }}>
              <ProgressBar value={calories / 2400} color={colors.lime} />
            </View>
            <View style={{ flex: 1 }}>
              <ProgressBar value={waterToday / 2000} color={colors.blue} />
            </View>
          </View>
        </View>
        <View style={styles.plusCircle}>
          <Ionicons name="add" size={24} color={colors.lime} />
        </View>
      </TouchableOpacity>
    </View>
  );
}

function BottomNav({ activeTab, onChange }: { activeTab: TabKey; onChange: (tab: TabKey) => void }) {
  return (
    <View style={styles.bottomNav}>
      {tabItems.map((tab) => {
        const active = activeTab === tab.key;
        return (
          <TouchableOpacity
            key={tab.key}
            activeOpacity={0.82}
            onPress={() => onChange(tab.key)}
            style={styles.navItem}
          >
            <Ionicons name={tab.icon} size={25} color={active ? colors.lime : colors.muted} />
            <Text style={[styles.navLabel, active && styles.navLabelActive]}>{tab.label}</Text>
            {active ? <View style={styles.navIndicator} /> : null}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

function ExerciseModal({
  exercise,
  visible,
  onClose,
  substitutionFilter,
  setSubstitutionFilter,
  onSelectSubstitution
}: {
  exercise: Exercise;
  visible: boolean;
  onClose: () => void;
  substitutionFilter: SubstitutionFilter;
  setSubstitutionFilter: (filter: SubstitutionFilter) => void;
  onSelectSubstitution: (exerciseId?: string) => void;
}) {
  const substitutions: Array<{
    name: string;
    meta: string;
    exerciseId?: string;
    filters: SubstitutionFilter[];
  }> = [
    {
      name: "Incline Dumbbell Press",
      meta: "Dumbbells - chest - intermediate",
      exerciseId: "incline",
      filters: ["Same muscle", "Same difficulty", "Same equipment"]
    },
    {
      name: "Machine Chest Press",
      meta: "Machine - chest - joint friendly",
      exerciseId: "machine",
      filters: ["Same muscle", "Same difficulty", "Same equipment"]
    },
    {
      name: "Push-ups",
      meta: "Home - chest - no equipment",
      filters: ["Same muscle", "Home alternative"]
    },
    {
      name: "Dumbbell Press",
      meta: "Dumbbells - chest - home or gym",
      filters: ["Same muscle", "Home alternative"]
    }
  ];
  const visibleSubstitutions = substitutions.filter((item) => item.filters.includes(substitutionFilter));

  return (
    <Modal animationType="slide" transparent visible={visible} onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <View style={styles.modalSheet}>
          <View style={styles.modalHandle} />
          <Image source={exercise.image} style={styles.modalImage} />
          <Text style={styles.greenEyebrow}>Exercise Detail</Text>
          <Text style={styles.modalTitle}>{exercise.name}</Text>
          <Text style={styles.modalBody}>
            {exercise.cue} Keep wrists stacked, shoulder blades pinned, and stop each rep before your hips lift.
          </Text>
          <View style={styles.planStatGrid}>
            <MiniStat label="Primary" value={exercise.primary} />
            <MiniStat label="Secondary" value={exercise.secondary} />
          </View>
          <View style={styles.replaceSection}>
            <Text style={styles.sectionLabel}>Replace Exercise</Text>
            <View style={styles.filterRow}>
              {(["Same muscle", "Same difficulty", "Same equipment", "Home alternative"] as SubstitutionFilter[]).map((filter) => (
                <Pill
                  key={filter}
                  label={filter}
                  active={substitutionFilter === filter}
                  onPress={() => setSubstitutionFilter(filter)}
                />
              ))}
            </View>
            {visibleSubstitutions.map((item) => (
              <TouchableOpacity
                key={item.name}
                activeOpacity={0.84}
                style={styles.substitutionRow}
                onPress={() => onSelectSubstitution(item.exerciseId)}
              >
                <View style={styles.substitutionIcon}>
                  <Ionicons name="swap-horizontal" size={18} color={colors.lime} />
                </View>
                <View style={styles.substitutionCopy}>
                  <Text style={styles.substitutionTitle}>{item.name}</Text>
                  <Text style={styles.substitutionMeta}>{item.meta}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.muted} />
              </TouchableOpacity>
            ))}
          </View>
          <TouchableOpacity activeOpacity={0.86} style={styles.primaryButton} onPress={onClose}>
            <Text style={styles.primaryButtonText}>Back to Session</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

function WorkoutFinishModal({
  visible,
  summary,
  readinessScore,
  onClose,
  onOpenNutrition
}: {
  visible: boolean;
  summary: WorkoutHistoryEntry | null;
  readinessScore: number;
  onClose: () => void;
  onOpenNutrition: () => void;
}) {
  if (!visible || !summary) {
    return null;
  }

  return (
    <Modal animationType="fade" transparent visible={visible} onRequestClose={onClose}>
      <View style={styles.celebrationBackdrop}>
        <View style={styles.finishCard}>
          <View style={styles.celebrationIconCircle}>
            <Ionicons name="trophy" size={52} color={colors.lime} />
          </View>
          <Text style={styles.celebrationCongrats}>Workout Completed</Text>
          <Text style={styles.finishTitle}>{summary.workoutName} Complete</Text>
          <Text style={styles.finishMeta}>
            {formatDuration(summary.duration)} - {summary.totalSets} sets - {summary.totalVolume.toLocaleString()}kg volume
          </Text>
          <View style={styles.finishGrid}>
            <MiniStat label="Calories" value={`${summary.calories}`} />
            <MiniStat label="PRs" value={`${summary.prs}`} />
            <MiniStat label="Readiness" value={`${readinessScore}%`} />
            <MiniStat label="Streak" value="1 day" />
          </View>
          <View style={styles.finishInsight}>
            <Text style={styles.greenEyebrow}>Next Action</Text>
            <Text style={styles.finishInsightText}>
              {summary.prs > 0 ? "New PR logged. Eat 30g protein and walk 10 minutes." : "Recover with protein, water, and an easy walk."}
            </Text>
          </View>
          <View style={styles.finishMuscles}>
            {summary.muscleGroups.map((muscle) => (
              <View key={muscle} style={styles.muscleChip}>
                <Text style={styles.muscleChipText}>{muscle}</Text>
              </View>
            ))}
          </View>
          <View style={styles.backupActions}>
            <TouchableOpacity activeOpacity={0.86} style={styles.primaryButton} onPress={onOpenNutrition}>
              <Ionicons name="restaurant-outline" size={19} color={colors.black} />
              <Text style={styles.primaryButtonText}>Log Protein</Text>
            </TouchableOpacity>
            <TouchableOpacity activeOpacity={0.86} style={styles.secondaryButton} onPress={onClose}>
              <Text style={styles.secondaryButtonText}>Done</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.panel,
    paddingTop: Platform.OS === "android" ? NativeStatusBar.currentHeight : 0,
    alignItems: "center",
    overflow: "hidden"
  },
  loading: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.panel
  },
  loadingText: {
    color: colors.text,
    fontFamily: fonts.semibold,
    fontSize: 18,
    textTransform: "uppercase"
  },
  phoneFrame: {
    flex: 1,
    backgroundColor: colors.panel,
    overflow: "hidden"
  },
  // Fill the screen edge-to-edge, no bezel or gaps.
  phoneFrameCompact: {
    width: "100%"
  },
  contentShell: {
    flex: 1
  },
  header: {
    height: 78,
    paddingHorizontal: 18,
    borderBottomWidth: 0,
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    backgroundColor: colors.panel
  },
  brandLockup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12
  },
  brandMark: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.lime,
    ...flatActionSurface
  },
  brand: {
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 18,
    lineHeight: 22,
    textTransform: "uppercase"
  },
  brandSubline: {
    color: colors.muted,
    fontFamily: fonts.medium,
    fontSize: 9,
    textTransform: "uppercase",
    marginTop: 1
  },
  brandAccent: {
    color: colors.lime,
    fontFamily: fonts.bold
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8
  },
  streakChip: {
    minHeight: 32,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.panelLift,
    paddingHorizontal: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 5
  },
  streakChipText: {
    color: colors.text,
    fontFamily: fonts.semibold,
    fontSize: 12
  },
  iconButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.ink,
    alignItems: "center",
    justifyContent: "center"
  },
  notificationDot: {
    position: "absolute",
    right: 8,
    top: 7,
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: colors.lime
  },
  scroll: {
    flex: 1
  },
  scrollContent: {
    paddingHorizontal: 14,
    paddingTop: 4,
    paddingBottom: 104
  },
  workoutIntro: {
    paddingHorizontal: 8,
    paddingBottom: 20,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: colors.border
  },
  eyebrow: {
    color: colors.black,
    fontFamily: fonts.semibold,
    fontSize: 13,
    textTransform: "uppercase",
    backgroundColor: colors.lime,
    alignSelf: "flex-start",
    borderRadius: 999,
    overflow: "hidden",
    paddingHorizontal: 10,
    paddingVertical: 5
  },
  greenEyebrow: {
    color: colors.black,
    fontFamily: fonts.semibold,
    fontSize: 12,
    textTransform: "uppercase",
    backgroundColor: colors.lime,
    alignSelf: "flex-start",
    borderRadius: 999,
    overflow: "hidden",
    paddingHorizontal: 8,
    paddingVertical: 3
  },
  pageTitle: {
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 30,
    lineHeight: 34,
    textTransform: "uppercase",
    marginTop: 4
  },
  subTitle: {
    color: colors.softText,
    fontSize: 17,
    marginTop: 4
  },
  dailyMissionCard: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 28,
    backgroundColor: colors.panel,
    padding: 14,
    gap: 13,
    ...flatSurface
  },
  activityHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between"
  },
  activityTitle: {
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 18
  },
  activityDate: {
    color: colors.muted,
    fontFamily: fonts.medium,
    fontSize: 10,
    marginTop: 2
  },
  infinityBadge: {
    width: 38,
    height: 28,
    borderRadius: 999,
    backgroundColor: colors.panelLift,
    alignItems: "center",
    justifyContent: "center"
  },
  weekStrip: {
    flexDirection: "row",
    justifyContent: "space-between",
    borderRadius: 20,
    backgroundColor: colors.ink,
    padding: 6
  },
  dayPill: {
    width: 36,
    minHeight: 48,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    gap: 3
  },
  dayPillActive: {
    backgroundColor: colors.lime
  },
  dayText: {
    color: colors.muted,
    fontFamily: fonts.semibold,
    fontSize: 10
  },
  dayNumber: {
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 12
  },
  dayTextActive: {
    color: colors.black
  },
  dailyMissionTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    backgroundColor: colors.lime,
    borderRadius: 22,
    padding: 12
  },
  dailyMissionCopy: {
    flex: 1,
    gap: 6
  },
  dailyMissionTitle: {
    color: colors.black,
    fontFamily: fonts.bold,
    fontSize: 20,
    lineHeight: 24
  },
  dailyMissionText: {
    color: colors.inkMuted,
    fontSize: 13,
    lineHeight: 18
  },
  missionRing: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 7,
    borderColor: colors.black,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.panel
  },
  missionRingText: {
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 19
  },
  missionStatsRow: {
    flexDirection: "row",
    gap: 8
  },
  miniFactor: {
    flex: 1,
    borderWidth: 0,
    borderRadius: 16,
    backgroundColor: colors.panelLift,
    padding: 10
  },
  miniFactorLabel: {
    color: colors.muted,
    fontFamily: fonts.semibold,
    fontSize: 11,
    textTransform: "uppercase"
  },
  miniFactorValue: {
    color: colors.text,
    fontFamily: fonts.semibold,
    fontSize: 13,
    marginTop: 4
  },
  commandCard: {
    marginTop: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 24,
    backgroundColor: colors.panelSoft,
    padding: 16,
    gap: 12,
    ...flatSurface
  },
  commandText: {
    color: colors.text,
    fontFamily: fonts.medium,
    fontSize: 16,
    lineHeight: 22
  },
  commandActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8
  },
  workoutHeroCard: {
    marginTop: 12,
    borderWidth: 0,
    borderRadius: 28,
    backgroundColor: colors.lime,
    padding: 18,
    gap: 8
  },
  heroWorkoutTitle: {
    color: colors.black,
    fontFamily: fonts.bold,
    fontSize: 36,
    lineHeight: 40
  },
  workoutFocus: {
    color: colors.black,
    fontFamily: fonts.medium,
    fontSize: 15
  },
  ctaRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 8
  },
  primaryCtaButton: {
    minHeight: 44,
    borderRadius: 999,
    backgroundColor: colors.lime,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    ...flatActionSurface
  },
  primaryCtaText: {
    color: colors.black,
    fontFamily: fonts.bold,
    fontSize: 13,
    textTransform: "uppercase"
  },
  secondaryCtaButton: {
    minHeight: 44,
    borderRadius: 999,
    borderWidth: 0,
    backgroundColor: colors.panelLift,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6
  },
  secondaryCtaText: {
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 13,
    textTransform: "uppercase"
  },
  liveSessionPanel: {
    marginTop: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 30,
    backgroundColor: colors.panelSoft,
    padding: 14,
    gap: 12,
    ...flatSurface
  },
  liveSessionStatus: {
    color: colors.black,
    fontFamily: fonts.semibold,
    fontSize: 12,
    textTransform: "uppercase",
    backgroundColor: colors.lime,
    borderRadius: 999,
    overflow: "hidden",
    paddingHorizontal: 8,
    paddingVertical: 3
  },
  sessionMetricsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8
  },
  metricTile: {
    flexGrow: 1,
    flexBasis: "47%",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.panelLift,
    padding: 12
  },
  metricTileLabel: {
    color: colors.muted,
    fontFamily: fonts.semibold,
    fontSize: 11,
    textTransform: "uppercase"
  },
  metricTileValue: {
    fontFamily: fonts.bold,
    fontSize: 23,
    marginTop: 4
  },
  currentSetCard: {
    borderRadius: 24,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.panelSoft
  },
  currentSetImage: {
    width: "100%",
    height: 220,
    backgroundColor: colors.panelSoft,
    borderRadius: 16
  },
  currentSetCopy: {
    padding: 14,
    gap: 5
  },
  currentSetTitle: {
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 24,
    lineHeight: 28
  },
  currentSetMeta: {
    color: colors.muted,
    fontSize: 14
  },
  sessionActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8
  },
  aiCoachCard: {
    marginTop: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 24,
    backgroundColor: colors.panelLift,
    padding: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    ...flatSurface
  },
  activityCard: {
    marginTop: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 28,
    backgroundColor: colors.panel,
    padding: 18,
    gap: 14,
    ...flatSurface
  },
  activityGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10
  },
  activityHelpText: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 20
  },
  enableTrackingButton: {
    borderWidth: 0,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 7,
    backgroundColor: colors.lime
  },
  enableTrackingText: {
    color: colors.black,
    fontFamily: fonts.semibold,
    fontSize: 12
  },
  switchPlanButton: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.panelSoft
  },
  switchPlanText: {
    color: colors.text,
    fontFamily: fonts.semibold,
    fontSize: 13,
    textTransform: "uppercase"
  },
  metricBand: {
    minHeight: 126,
    paddingVertical: 18,
    flexDirection: "row",
    alignItems: "center",
    gap: 10
  },
  timeMetric: {
    flex: 1.58
  },
  timerText: {
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 30,
    lineHeight: 35,
    letterSpacing: 0
  },
  metricLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    marginTop: 10
  },
  liveDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.lime
  },
  liveDotPaused: {
    backgroundColor: colors.lime
  },
  metricLabel: {
    color: colors.muted,
    fontFamily: fonts.semibold,
    fontSize: 13,
    textTransform: "uppercase"
  },
  metricDivider: {
    width: 1,
    height: 78,
    backgroundColor: colors.border
  },
  smallMetric: {
    flex: 0.94,
    gap: 8
  },
  calorieMetric: {
    flex: 0.7,
    gap: 8
  },
  metricHeading: {
    color: colors.muted,
    fontFamily: fonts.semibold,
    fontSize: 13,
    textTransform: "uppercase"
  },
  metricValueRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8
  },
  metricValue: {
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 29,
    lineHeight: 34
  },
  orangeText: {
    color: colors.lime
  },
  intensityBars: {
    flexDirection: "row",
    gap: 3
  },
  intensityBar: {
    flex: 1,
    height: 6,
    borderRadius: 3
  },
  stepCard: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    backgroundColor: colors.panel,
    padding: 14,
    marginBottom: 16,
    gap: 12,
    ...flatDepth
  },
  stepTopRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12
  },
  stepCount: {
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 42,
    lineHeight: 46
  },
  stepStatusPill: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.lime,
    paddingHorizontal: 10,
    paddingVertical: 7,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: colors.limeSoft
  },
  stepStatusPillMuted: {
    borderColor: colors.border,
    backgroundColor: colors.panelSoft
  },
  stepStatusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.lime
  },
  stepStatusDotMuted: {
    backgroundColor: colors.muted
  },
  stepStatusText: {
    color: colors.text,
    fontFamily: fonts.semibold,
    fontSize: 12,
    textTransform: "uppercase"
  },
  stepGoalRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12
  },
  stepGoalText: {
    color: colors.softText,
    fontFamily: fonts.medium,
    fontSize: 13,
    marginTop: 10
  },
  stepGoalControls: {
    flexDirection: "row",
    gap: 8
  },
  stepGoalButton: {
    width: 34,
    height: 34,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.panelLift
  },
  stepHelpText: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 18
  },
  exercisePanel: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
    overflow: "hidden",
    backgroundColor: colors.panel,
    ...flatPanelDepth
  },
  exerciseHero: {
    minHeight: 266,
    position: "relative",
    overflow: "hidden",
    backgroundColor: colors.black
  },
  exerciseHeroImage: {
    position: "absolute",
    top: 0,
    right: 0,
    width: "60%",
    height: "100%",
    opacity: 0.9
  },
  exerciseScrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.28)"
  },
  exerciseOverlay: {
    flex: 1,
    minHeight: 266,
    padding: 14,
    flexDirection: "row",
    justifyContent: "space-between",
    backgroundColor: "rgba(0,0,0,0.16)"
  },
  exerciseCopy: {
    width: "56%",
    gap: 10,
    justifyContent: "center"
  },
  exerciseTitle: {
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 27,
    lineHeight: 31,
    textTransform: "uppercase"
  },
  exerciseTag: {
    alignSelf: "flex-start",
    borderColor: colors.muted,
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 11,
    paddingVertical: 7
  },
  exerciseTagText: {
    color: colors.text,
    fontFamily: fonts.semibold,
    fontSize: 13,
    textTransform: "uppercase"
  },
  infoLine: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10
  },
  infoText: {
    color: colors.softText,
    flex: 1,
    fontSize: 14,
    lineHeight: 19
  },
  videoButton: {
    width: 44,
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.muted,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.42)"
  },
  setTable: {
    backgroundColor: "rgba(255,255,255,0.02)"
  },
  setRow: {
    minHeight: 64,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    gap: 8
  },
  setHeaderRow: {
    minHeight: 38
  },
  activeSetRow: {
    backgroundColor: "rgba(131,242,11,0.06)"
  },
  setHeaderText: {
    color: colors.muted,
    fontFamily: fonts.medium,
    fontSize: 12,
    textTransform: "uppercase",
    flex: 0.72
  },
  weightHeader: {
    flex: 1.55,
    textAlign: "center"
  },
  setNumber: {
    color: colors.text,
    fontFamily: fonts.semibold,
    fontSize: 23,
    flex: 0.55
  },
  statusCell: {
    flex: 0.8
  },
  repsControl: {
    flex: 1.18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between"
  },
  miniAdjustButton: {
    width: 25,
    height: 25,
    borderRadius: 9,
    backgroundColor: colors.panelLift,
    alignItems: "center",
    justifyContent: "center"
  },
  weightControl: {
    flex: 1.66,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: 13,
    paddingHorizontal: 2,
    paddingVertical: 4
  },
  weightControlActive: {
    borderWidth: 1,
    borderColor: colors.lime
  },
  adjustButton: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: colors.panelLift,
    alignItems: "center",
    justifyContent: "center"
  },
  setValue: {
    color: colors.text,
    fontFamily: fonts.semibold,
    fontSize: 23,
    textAlign: "center",
    flex: 0.72
  },
  activeSetValue: {
    color: colors.lime
  },
  restRow: {
    minHeight: 66,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between"
  },
  restInfo: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10
  },
  restLabel: {
    color: colors.muted,
    fontFamily: fonts.semibold,
    fontSize: 14,
    textTransform: "uppercase"
  },
  restTime: {
    color: colors.lime,
    fontFamily: fonts.semibold,
    fontSize: 18
  },
  skipButton: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingVertical: 9,
    paddingHorizontal: 18,
    backgroundColor: colors.panelSoft
  },
  skipText: {
    color: colors.text,
    fontFamily: fonts.semibold,
    fontSize: 13,
    textTransform: "uppercase"
  },
  sectionPanel: {
    marginTop: 12,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.panelSoft,
    padding: 14,
    ...flatSurface
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10
  },
  sectionLabel: {
    color: colors.muted,
    fontFamily: fonts.semibold,
    fontSize: 12,
    textTransform: "uppercase"
  },
  // Eyebrow override for the few labels sitting on light (lime) surfaces.
  sectionLabelInk: {
    color: colors.black
  },
  viewAllButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4
  },
  viewAllText: {
    color: colors.lime,
    fontFamily: fonts.semibold,
    fontSize: 13,
    textTransform: "uppercase"
  },
  exerciseRow: {
    minHeight: 86,
    borderTopWidth: 1,
    borderTopColor: "rgba(0,0,0,0.09)",
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12
  },
  exerciseThumb: {
    width: 90,
    height: 58,
    borderRadius: 16,
    backgroundColor: colors.panelSoft
  },
  exerciseRowCopy: {
    flex: 1
  },
  exerciseRowTitle: {
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 17,
    lineHeight: 21,
    textTransform: "uppercase"
  },
  exerciseRowMeta: {
    color: colors.muted,
    fontSize: 14
  },
  exerciseRowHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8
  },
  rowTag: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 10,
    paddingVertical: 3
  },
  rowTagText: {
    color: colors.lime,
    fontFamily: fonts.semibold,
    fontSize: 11,
    textTransform: "uppercase"
  },
  exerciseMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 8
  },
  exerciseMetaGap: {
    marginLeft: 8
  },
  // Featured workout card (lime hero with image + stats)
  featuredCard: {
    marginTop: 12,
    borderWidth: 1,
    borderColor: colors.lime,
    borderRadius: 28,
    backgroundColor: colors.lime,
    padding: 20,
    minHeight: 184,
    overflow: "hidden",
    flexDirection: "row",
    alignItems: "center",
    ...flatActionSurface
  },
  featuredCopy: {
    flex: 1,
    gap: 10,
    zIndex: 2
  },
  featuredTitle: {
    color: colors.black,
    fontFamily: fonts.bold,
    fontSize: 26,
    lineHeight: 28,
    textTransform: "uppercase"
  },
  featuredStatsRow: {
    flexDirection: "row",
    gap: 16
  },
  featuredStat: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5
  },
  featuredStatText: {
    color: colors.black,
    fontFamily: fonts.semibold,
    fontSize: 13
  },
  startNowButton: {
    alignSelf: "flex-start",
    marginTop: 4,
    minHeight: 40,
    borderRadius: 999,
    backgroundColor: colors.black,
    paddingHorizontal: 18,
    flexDirection: "row",
    alignItems: "center",
    gap: 7
  },
  startNowText: {
    color: colors.lime,
    fontFamily: fonts.bold,
    fontSize: 13,
    textTransform: "uppercase"
  },
  featuredImage: {
    position: "absolute",
    right: -6,
    bottom: 0,
    width: 150,
    height: 178,
    resizeMode: "contain",
    zIndex: 1
  },
  // Section header (title + see all) used between cards
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 22,
    marginBottom: 12
  },
  sectionTitle: {
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 18,
    textTransform: "uppercase"
  },
  // Health metric cards with mini bar charts
  healthMetricsRow: {
    flexDirection: "row",
    gap: 12
  },
  healthMetricCard: {
    flex: 1,
    borderRadius: 22,
    backgroundColor: colors.panelSoft,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    gap: 12,
    ...flatSurface
  },
  healthMetricTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between"
  },
  healthMetricLabel: {
    color: colors.muted,
    fontFamily: fonts.semibold,
    fontSize: 13
  },
  healthMetricIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.panelLift
  },
  healthMetricValue: {
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 28
  },
  healthMetricBottom: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between"
  },
  unitPill: {
    borderRadius: 999,
    backgroundColor: colors.panelLift,
    paddingHorizontal: 10,
    paddingVertical: 4
  },
  unitPillText: {
    color: colors.muted,
    fontFamily: fonts.semibold,
    fontSize: 11,
    textTransform: "uppercase"
  },
  miniBars: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 3,
    height: 30
  },
  miniBar: {
    width: 4,
    borderRadius: 2,
    backgroundColor: colors.lime
  },
  // Workout training page (photo header + warmup + start)
  trainHero: {
    height: 300,
    borderRadius: 16,
    overflow: "hidden",
    marginTop: 4,
    justifyContent: "flex-end",
    backgroundColor: colors.panelSoft,
    borderWidth: 1,
    borderColor: colors.border
  },
  trainHeroImage: {
    ...StyleSheet.absoluteFillObject,
    width: "100%",
    height: "100%",
    resizeMode: "cover"
  },
  trainHeroShade: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.32)"
  },
  trainTopBar: {
    position: "absolute",
    top: 16,
    left: 16,
    right: 16,
    flexDirection: "row",
    justifyContent: "space-between"
  },
  trainIconBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.45)"
  },
  trainHeroTitle: {
    color: colors.white,
    fontFamily: fonts.bold,
    fontSize: 34,
    lineHeight: 36,
    padding: 20,
    textTransform: "uppercase"
  },
  trainStatsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 18,
    gap: 14
  },
  trainBigValue: {
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 40
  },
  trainBigLabel: {
    color: colors.muted,
    fontFamily: fonts.semibold,
    fontSize: 14,
    textTransform: "uppercase"
  },
  trainNext: {
    flex: 1,
    maxWidth: 230,
    borderRadius: 18,
    backgroundColor: colors.panelSoft,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 12
  },
  trainNextCopy: {
    flex: 1
  },
  trainNextLabel: {
    color: colors.muted,
    fontFamily: fonts.semibold,
    fontSize: 12,
    textTransform: "uppercase"
  },
  trainNextName: {
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 15,
    marginTop: 2
  },
  trainNextThumb: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: colors.panelSoft
  },
  partChipsRow: {
    flexDirection: "row",
    gap: 10,
    paddingVertical: 2,
    paddingRight: 8
  },
  partChip: {
    minHeight: 40,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.panelSoft,
    paddingHorizontal: 18,
    alignItems: "center",
    justifyContent: "center"
  },
  partChipActive: {
    backgroundColor: colors.lime,
    borderColor: colors.lime
  },
  partChipText: {
    color: colors.muted,
    fontFamily: fonts.semibold,
    fontSize: 14,
    textTransform: "uppercase"
  },
  partChipTextActive: {
    color: colors.black
  },
  trainListRow: {
    minHeight: 80,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 8
  },
  trainListThumb: {
    width: 72,
    height: 60,
    borderRadius: 16,
    backgroundColor: colors.panelSoft
  },
  trainStartRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 22,
    marginBottom: 8
  },
  trainStartButton: {
    flex: 1,
    minHeight: 56,
    borderRadius: 999,
    backgroundColor: colors.lime,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    ...flatActionSurface
  },
  trainStartText: {
    color: colors.black,
    fontFamily: fonts.bold,
    fontSize: 15,
    textTransform: "uppercase"
  },
  trainMusicButton: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.panelLift,
    borderWidth: 1,
    borderColor: colors.border
  },
  quickDock: {
    marginTop: 18,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.panel,
    overflow: "hidden",
    ...flatPanelDepth
  },
  quickDockItem: {
    minHeight: 76,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 12
  },
  quickCopy: {
    flex: 1,
    gap: 2
  },
  quickLabel: {
    color: colors.muted,
    fontFamily: fonts.medium,
    fontSize: 12,
    textTransform: "uppercase"
  },
  quickTitle: {
    color: colors.text,
    fontFamily: fonts.semibold,
    fontSize: 15
  },
  quickMeta: {
    color: colors.softText,
    fontSize: 13
  },
  quickDivider: {
    height: 1,
    backgroundColor: colors.border
  },
  dockBookButton: {
    backgroundColor: colors.lime,
    borderRadius: 13,
    paddingHorizontal: 13,
    paddingVertical: 12
  },
  dockBookText: {
    color: colors.black,
    fontFamily: fonts.bold,
    fontSize: 13,
    textTransform: "uppercase"
  },
  plusCircle: {
    width: 43,
    height: 43,
    borderRadius: 15,
    borderWidth: 2,
    borderColor: colors.lime,
    alignItems: "center",
    justifyContent: "center"
  },
  bottomNav: {
    height: 70,
    marginHorizontal: 18,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 35,
    backgroundColor: colors.panelSoft,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    paddingBottom: 4,
    ...flatActionSurface
  },
  navItem: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
    gap: 5
  },
  navLabel: {
    color: colors.muted,
    fontFamily: fonts.semibold,
    fontSize: 9,
    textTransform: "uppercase"
  },
  navLabelActive: {
    color: colors.lime
  },
  navIndicator: {
    position: "absolute",
    top: 5,
    width: 34,
    height: 34,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.lime,
    backgroundColor: colors.limeSoft,
    zIndex: -1
  },
  tabLead: {
    color: colors.softText,
    fontSize: 15,
    lineHeight: 21,
    marginTop: 8,
    marginBottom: 16
  },
  planCard: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 24,
    backgroundColor: colors.panelSoft,
    padding: 15,
    marginBottom: 12,
    gap: 12,
    ...flatSurface
  },
  planCardActive: {
    borderColor: colors.lime,
    backgroundColor: colors.lime,
    ...flatActionSurface
  },
  planTopline: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12
  },
  planName: {
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 23,
    textTransform: "uppercase"
  },
  planNameActive: {
    color: colors.black
  },
  planTextActive: {
    color: colors.inkMuted
  },
  planMeta: {
    color: colors.muted,
    fontSize: 14,
    marginTop: 3
  },
  planEmphasis: {
    color: colors.muted,
    fontFamily: fonts.medium,
    fontSize: 14
  },
  progressTrack: {
    height: 8,
    borderRadius: 999,
    backgroundColor: colors.panelLift,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden"
  },
  progressFill: {
    height: "100%",
    borderRadius: 3,
    ...flatProgressFill
  },
  planDetailTitle: {
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 28,
    marginTop: 7,
    textTransform: "uppercase"
  },
  planStatGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 12
  },
  miniStat: {
    flexGrow: 1,
    flexBasis: "45%",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.panelLift,
    padding: 12
  },
  miniStatLabel: {
    color: colors.muted,
    fontFamily: fonts.medium,
    fontSize: 12,
    textTransform: "uppercase"
  },
  miniStatValue: {
    color: colors.text,
    fontFamily: fonts.semibold,
    fontSize: 17,
    marginTop: 5
  },
  emptyState: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingVertical: 18,
    flexDirection: "row",
    alignItems: "center",
    gap: 12
  },
  emptyCopy: {
    flex: 1
  },
  emptyTitle: {
    color: colors.text,
    fontFamily: fonts.semibold,
    fontSize: 16
  },
  emptyBody: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 18,
    marginTop: 3
  },
  classCard: {
    borderWidth: 0,
    borderRadius: 22,
    backgroundColor: colors.panelSoft,
    padding: 14,
    marginBottom: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 12
  },
  classIcon: {
    width: 50,
    height: 50,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.limeSoft
  },
  classCopy: {
    flex: 1
  },
  className: {
    color: colors.text,
    fontFamily: fonts.semibold,
    fontSize: 17
  },
  classMeta: {
    color: colors.muted,
    fontSize: 13,
    marginTop: 4
  },
  classSpots: {
    color: colors.lime,
    fontFamily: fonts.medium,
    fontSize: 12,
    marginTop: 4,
    textTransform: "uppercase"
  },
  bookButton: {
    minWidth: 70,
    alignItems: "center",
    borderRadius: 13,
    borderWidth: 1,
    borderColor: colors.lime,
    paddingVertical: 11,
    paddingHorizontal: 13
  },
  bookButtonActive: {
    backgroundColor: colors.lime
  },
  bookText: {
    color: colors.lime,
    fontFamily: fonts.bold,
    fontSize: 13,
    textTransform: "uppercase"
  },
  bookTextActive: {
    color: colors.black
  },
  nutritionHero: {
    borderWidth: 0,
    borderRadius: 24,
    backgroundColor: colors.panelSoft,
    padding: 14,
    marginTop: 14,
    gap: 12
  },
  mealTypeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginVertical: 14
  },
  scannerButton: {
    minHeight: 78,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.panelLift,
    padding: 14,
    marginBottom: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    ...flatSurface
  },
  scannerIconBox: {
    width: 50,
    height: 50,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.limeSoft
  },
  scannerButtonCopy: {
    flex: 1
  },
  scannerButtonTitle: {
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 20,
    textTransform: "uppercase"
  },
  scannerButtonMeta: {
    color: colors.muted,
    fontSize: 13,
    marginTop: 3
  },
  pill: {
    borderWidth: 0,
    borderRadius: 999,
    paddingHorizontal: 13,
    paddingVertical: 9,
    backgroundColor: colors.panelLift
  },
  pillActive: {
    backgroundColor: colors.black
  },
  pillText: {
    color: colors.text,
    fontFamily: fonts.medium,
    fontSize: 13
  },
  pillTextActive: {
    color: colors.white
  },
  logPanel: {
    borderWidth: 0,
    borderRadius: 24,
    backgroundColor: colors.panelSoft,
    padding: 14,
    gap: 10
  },
  input: {
    minHeight: 48,
    borderRadius: 18,
    borderWidth: 0,
    backgroundColor: colors.panelLift,
    color: colors.text,
    paddingHorizontal: 12,
    fontFamily: fonts.regular,
    fontSize: 15
  },
  inputRow: {
    flexDirection: "row",
    gap: 10
  },
  halfInput: {
    flex: 1
  },
  primaryButton: {
    minHeight: 50,
    borderRadius: 999,
    backgroundColor: colors.lime,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    ...flatActionSurface
  },
  primaryButtonText: {
    color: colors.black,
    fontFamily: fonts.bold,
    fontSize: 14,
    textTransform: "uppercase"
  },
  mealRow: {
    minHeight: 64,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12
  },
  mealTitle: {
    color: colors.text,
    fontFamily: fonts.semibold,
    fontSize: 16
  },
  mealMeta: {
    color: colors.muted,
    marginTop: 4,
    fontSize: 13
  },
  mealCalories: {
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 20
  },
  profileHero: {
    borderWidth: 0,
    borderRadius: 24,
    backgroundColor: colors.panelLift,
    padding: 16,
    marginTop: 14,
    marginBottom: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 14
  },
  avatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.lime
  },
  avatarText: {
    color: colors.black,
    fontFamily: fonts.bold,
    fontSize: 26
  },
  profileName: {
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 25
  },
  profileMeta: {
    color: colors.muted,
    marginTop: 4
  },
  preferenceRow: {
    minHeight: 52,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between"
  },
  preferenceText: {
    color: colors.text,
    fontFamily: fonts.medium,
    fontSize: 15
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.72)",
    justifyContent: "flex-end"
  },
  modalSheet: {
    backgroundColor: colors.panelSoft,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    gap: 12
  },
  scannerSheet: {
    maxHeight: "94%",
    backgroundColor: colors.panelSoft,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    gap: 12
  },
  scannerHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12
  },
  scannerCloseButton: {
    width: 42,
    height: 42,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.panelLift
  },
  cameraShell: {
    height: 250,
    borderRadius: 20,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.black
  },
  cameraPreview: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center"
  },
  cameraPermissionPanel: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 18,
    gap: 14
  },
  scanFrame: {
    width: "72%",
    height: 132,
    position: "relative"
  },
  scanCornerTopLeft: {
    position: "absolute",
    top: 0,
    left: 0,
    width: 34,
    height: 34,
    borderTopWidth: 3,
    borderLeftWidth: 3,
    borderColor: colors.lime
  },
  scanCornerTopRight: {
    position: "absolute",
    top: 0,
    right: 0,
    width: 34,
    height: 34,
    borderTopWidth: 3,
    borderRightWidth: 3,
    borderColor: colors.lime
  },
  scanCornerBottomLeft: {
    position: "absolute",
    bottom: 0,
    left: 0,
    width: 34,
    height: 34,
    borderBottomWidth: 3,
    borderLeftWidth: 3,
    borderColor: colors.lime
  },
  scanCornerBottomRight: {
    position: "absolute",
    bottom: 0,
    right: 0,
    width: 34,
    height: 34,
    borderBottomWidth: 3,
    borderRightWidth: 3,
    borderColor: colors.lime
  },
  scanActions: {
    flexDirection: "row",
    gap: 10
  },
  secondaryButton: {
    flex: 1,
    minHeight: 46,
    borderRadius: 999,
    borderWidth: 0,
    backgroundColor: colors.panelLift,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7
  },
  secondaryButtonText: {
    color: colors.text,
    fontFamily: fonts.semibold,
    fontSize: 13,
    textTransform: "uppercase"
  },
  modalHandle: {
    width: 46,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    alignSelf: "center"
  },
  modalImage: {
    width: "100%",
    height: 190,
    borderRadius: 16,
    backgroundColor: colors.panelSoft
  },
  modalTitle: {
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 30,
    lineHeight: 34,
    textTransform: "uppercase"
  },
  modalBody: {
    color: colors.muted,
    fontSize: 15,
    lineHeight: 22
  },
  tipCard: {
    borderWidth: 0,
    borderRadius: 22,
    backgroundColor: colors.panelSoft,
    padding: 12,
    marginTop: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12
  },
  tipIconBox: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: colors.panelLift,
    alignItems: "center",
    justifyContent: "center"
  },
  tipCopy: {
    flex: 1,
    gap: 2
  },
  tipTitle: {
    color: colors.muted,
    fontFamily: fonts.semibold,
    fontSize: 12,
    textTransform: "uppercase"
  },
  tipBody: {
    color: colors.softText,
    fontSize: 13,
    lineHeight: 18
  },
  restControls: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8
  },
  restAdjustButton: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingVertical: 9,
    paddingHorizontal: 12,
    backgroundColor: colors.panelSoft
  },
  restAdjustText: {
    color: colors.softText,
    fontFamily: fonts.semibold,
    fontSize: 12
  },
  hydrationCard: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    backgroundColor: colors.panel,
    padding: 14,
    marginTop: 14,
    gap: 12
  },
  hydrationHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between"
  },
  hydrationHeaderTitle: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8
  },
  hydrationTitle: {
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 20,
    textTransform: "uppercase"
  },
  hydrationTarget: {
    color: colors.blue,
    fontFamily: fonts.bold,
    fontSize: 17
  },
  waterControls: {
    flexDirection: "row",
    gap: 10,
    marginTop: 4
  },
  waterButton: {
    flex: 1,
    minHeight: 44,
    borderRadius: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6
  },
  waterButton250: {
    backgroundColor: colors.blue
  },
  waterButton500: {
    backgroundColor: colors.blue
  },
  waterButtonText: {
    color: colors.white,
    fontFamily: fonts.bold,
    fontSize: 13,
    textTransform: "uppercase"
  },
  waterResetButton: {
    width: 44,
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.panelSoft
  },
  presetsContainer: {
    marginVertical: 14
  },
  presetHeading: {
    color: colors.muted,
    fontFamily: fonts.semibold,
    fontSize: 13,
    textTransform: "uppercase",
    marginBottom: 8
  },
  presetsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8
  },
  presetItem: {
    flexGrow: 1,
    flexBasis: "47%",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.panelSoft,
    padding: 10,
    gap: 2
  },
  presetItemTitle: {
    color: colors.text,
    fontFamily: fonts.semibold,
    fontSize: 13
  },
  presetItemMeta: {
    color: colors.lime,
    fontFamily: fonts.medium,
    fontSize: 11
  },
  classPresetsContainer: {
    marginBottom: 16
  },
  classPresetsHeading: {
    color: colors.muted,
    fontFamily: fonts.semibold,
    fontSize: 13,
    textTransform: "uppercase",
    marginBottom: 8
  },
  classPresetsRow: {
    flexDirection: "row",
    gap: 8
  },
  classPresetCard: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.panelSoft,
    padding: 10,
    gap: 4
  },
  classPresetName: {
    color: colors.text,
    fontFamily: fonts.semibold,
    fontSize: 12
  },
  classPresetMeta: {
    color: colors.lime,
    fontSize: 10
  },
  healthScoreCard: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 26,
    backgroundColor: colors.panelSoft,
    padding: 16,
    marginBottom: 16,
    gap: 12,
    ...flatSurface
  },
  healthScoreRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12
  },
  healthScoreDetails: {
    flex: 1,
    gap: 4
  },
  healthScoreTitle: {
    fontFamily: fonts.bold,
    fontSize: 22,
    textTransform: "uppercase"
  },
  healthScoreTip: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 18
  },
  healthScoreRing: {
    width: 78,
    height: 78,
    borderRadius: 39,
    borderWidth: 5,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.panel,
    ...flatSurface
  },
  healthScoreText: {
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 20
  },
  scoreBarTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.panelLift,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden"
  },
  scoreBarFill: {
    height: "100%",
    borderRadius: 3
  },
  celebrationBackdrop: {
    flex: 1,
    backgroundColor: "rgba(3, 4, 3, 0.93)",
    alignItems: "center",
    justifyContent: "center",
    padding: 24
  },
  particleContainer: {
    ...StyleSheet.absoluteFillObject,
    overflow: "hidden"
  },
  particle: {
    position: "absolute"
  },
  celebrationCard: {
    width: "100%",
    maxWidth: 360,
    borderRadius: 28,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.panel,
    padding: 28,
    alignItems: "center",
    ...flatActionSurface
  },
  celebrationIconCircle: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: colors.limeSoft,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 20,
    borderWidth: 1,
    borderColor: colors.lime
  },
  celebrationCongrats: {
    color: colors.muted,
    fontFamily: fonts.semibold,
    fontSize: 14,
    textTransform: "uppercase",
    letterSpacing: 2,
    marginBottom: 8
  },
  celebrationTitle: {
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 32,
    textAlign: "center",
    textTransform: "uppercase",
    marginBottom: 12
  },
  celebrationSubtitle: {
    color: colors.softText,
    fontFamily: fonts.regular,
    fontSize: 16,
    lineHeight: 22,
    textAlign: "center",
    marginBottom: 26
  },
  celebrationButton: {
    minHeight: 52,
    width: "100%",
    borderRadius: 16,
    backgroundColor: colors.lime,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    ...flatActionSurface
  },
  celebrationButtonText: {
    color: colors.black,
    fontFamily: fonts.bold,
    fontSize: 15,
    textTransform: "uppercase"
  },
  metricsSteppersRow: {
    flexDirection: "row",
    gap: 12,
    marginTop: 8
  },
  stepperContainerWrapper: {
    flex: 1,
    gap: 6
  },
  inputLabel: {
    color: colors.muted,
    fontFamily: fonts.semibold,
    fontSize: 12,
    textTransform: "uppercase"
  },
  stepperContainer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.panelSoft,
    paddingHorizontal: 6,
    height: 48
  },
  stepperButton: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: colors.panelLift,
    alignItems: "center",
    justifyContent: "center"
  },
  stepperValue: {
    color: colors.text,
    fontFamily: fonts.semibold,
    fontSize: 14
  },
  finishWorkoutButton: {
    minHeight: 48,
    borderRadius: 16,
    backgroundColor: colors.lime,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7
  },
  finishWorkoutText: {
    color: colors.black,
    fontFamily: fonts.bold,
    fontSize: 13,
    textTransform: "uppercase"
  },
  overloadCard: {
    marginTop: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 24,
    backgroundColor: colors.panelLift,
    padding: 16,
    gap: 12,
    ...flatSurface
  },
  overloadTitle: {
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 20,
    marginTop: 3
  },
  recommendationCallout: {
    borderRadius: 16,
    backgroundColor: colors.panelSoft,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 13,
    gap: 4
  },
  recommendationStatus: {
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 14,
    textTransform: "uppercase"
  },
  recommendationNext: {
    color: colors.muted,
    fontSize: 15,
    lineHeight: 21
  },
  progressHeroCard: {
    borderWidth: 1,
    borderColor: colors.lime,
    borderRadius: 28,
    backgroundColor: colors.lime,
    padding: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 14,
    marginBottom: 16,
    ...flatActionSurface
  },
  progressHeroValue: {
    color: colors.black,
    fontFamily: fonts.bold,
    fontSize: 42,
    lineHeight: 46
  },
  progressHeroMeta: {
    color: colors.inkMuted,
    fontSize: 14,
    marginTop: 3
  },
  progressSparkline: {
    width: 112,
    height: 76,
    borderRadius: 16,
    backgroundColor: colors.black,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-around",
    padding: 10
  },
  sparkBar: {
    width: 8,
    borderRadius: 999,
    backgroundColor: colors.lime
  },
  weightGraph: {
    height: 108,
    borderRadius: 16,
    backgroundColor: colors.panelLift,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-around",
    padding: 12,
    marginTop: 12
  },
  weightPoint: {
    width: 18,
    borderTopLeftRadius: 999,
    borderTopRightRadius: 999,
    backgroundColor: colors.lime
  },
  historyCard: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    backgroundColor: colors.panelSoft,
    padding: 12,
    marginTop: 10,
    gap: 5,
    ...flatSurface
  },
  historyTopline: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10
  },
  historyTitle: {
    flex: 1,
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 16
  },
  historyPr: {
    color: colors.black,
    backgroundColor: colors.lime,
    borderRadius: 999,
    overflow: "hidden",
    paddingHorizontal: 9,
    paddingVertical: 4,
    fontFamily: fonts.bold,
    fontSize: 11,
    textTransform: "uppercase"
  },
  historyMeta: {
    color: colors.muted,
    fontSize: 14
  },
  historySubMeta: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 17
  },
  photoSlots: {
    flexDirection: "row",
    gap: 10,
    marginTop: 12
  },
  photoSlot: {
    flex: 1,
    minHeight: 112,
    borderRadius: 18,
    borderWidth: 0,
    backgroundColor: colors.panelLift,
    alignItems: "center",
    justifyContent: "center",
    gap: 8
  },
  photoSlotText: {
    color: colors.muted,
    fontFamily: fonts.semibold,
    fontSize: 12,
    textTransform: "uppercase"
  },
  balanceRow: {
    gap: 7,
    marginTop: 12
  },
  balanceLabel: {
    color: colors.text,
    fontFamily: fonts.semibold,
    fontSize: 13
  },
  balanceTrack: {
    height: 9,
    borderRadius: 999,
    backgroundColor: colors.ink,
    overflow: "hidden"
  },
  balanceFill: {
    height: "100%",
    borderRadius: 999,
    backgroundColor: colors.lime
  },
  readinessHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12
  },
  readinessScore: {
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 38,
    lineHeight: 42,
    marginTop: 4
  },
  readinessBadge: {
    borderRadius: 999,
    borderWidth: 0,
    backgroundColor: colors.panelLift,
    paddingHorizontal: 11,
    paddingVertical: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 6
  },
  readinessBadgeText: {
    color: colors.text,
    fontFamily: fonts.semibold,
    fontSize: 12,
    textTransform: "uppercase"
  },
  readinessAdvice: {
    color: colors.muted,
    fontSize: 15,
    lineHeight: 21,
    marginTop: 8
  },
  readinessControls: {
    gap: 10,
    marginTop: 14
  },
  readinessControl: {
    minHeight: 62,
    borderRadius: 18,
    borderWidth: 0,
    backgroundColor: colors.panelLift,
    padding: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 12
  },
  readinessControlCopy: {
    flex: 1,
    gap: 8
  },
  readinessControlLabel: {
    color: colors.text,
    fontFamily: fonts.semibold,
    fontSize: 14
  },
  readinessStepper: {
    width: 116,
    height: 42,
    borderRadius: 14,
    backgroundColor: colors.panelSoft,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around"
  },
  privacyText: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 8
  },
  backupActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 12
  },
  backupInput: {
    minHeight: 128,
    textAlignVertical: "top",
    marginTop: 12
  },
  resetButton: {
    minHeight: 50,
    borderRadius: 999,
    borderWidth: 0,
    backgroundColor: colors.panelLift,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7
  },
  resetButtonText: {
    color: colors.red,
    fontFamily: fonts.bold,
    fontSize: 13,
    textTransform: "uppercase"
  },
  replaceSection: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 14,
    marginTop: 14,
    gap: 10
  },
  filterRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8
  },
  substitutionRow: {
    minHeight: 58,
    borderRadius: 18,
    borderWidth: 0,
    backgroundColor: colors.panelLift,
    padding: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 10
  },
  substitutionIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: colors.panelLift,
    alignItems: "center",
    justifyContent: "center"
  },
  substitutionCopy: {
    flex: 1,
    gap: 2
  },
  substitutionTitle: {
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 14
  },
  substitutionMeta: {
    color: colors.muted,
    fontSize: 12
  },
  finishCard: {
    width: "100%",
    maxWidth: 380,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.panelSoft,
    padding: 24,
    alignItems: "center",
    ...flatSurface
  },
  finishTitle: {
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 29,
    lineHeight: 34,
    textAlign: "center",
    textTransform: "uppercase",
    marginBottom: 8
  },
  finishMeta: {
    color: colors.inkMuted,
    textAlign: "center",
    fontSize: 15,
    lineHeight: 21,
    marginBottom: 14
  },
  finishGrid: {
    width: "100%",
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8
  },
  finishInsight: {
    width: "100%",
    borderRadius: 16,
    borderWidth: 0,
    backgroundColor: colors.panelLift,
    padding: 13,
    marginTop: 12,
    gap: 4
  },
  finishInsightText: {
    color: colors.text,
    fontSize: 15,
    lineHeight: 21
  },
  finishMuscles: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 8,
    marginTop: 12
  },
  muscleChip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.panelSoft,
    paddingHorizontal: 10,
    paddingVertical: 7
  },
  muscleChipText: {
    color: colors.softText,
    fontFamily: fonts.semibold,
    fontSize: 12,
    textTransform: "uppercase"
  },
  badgesGrid: {
    gap: 8,
    marginTop: 10
  },
  badgeCard: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 16,
    padding: 10,
    gap: 12
  },
  badgeCardActive: {
    borderColor: colors.border,
    backgroundColor: colors.panelSoft
  },
  badgeCardLocked: {
    borderColor: colors.border,
    backgroundColor: "transparent",
    opacity: 0.4
  },
  badgeIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.panelSoft
  },
  badgeCopy: {
    flex: 1,
    gap: 2
  },
  badgeLabel: {
    color: colors.muted,
    fontFamily: fonts.bold,
    fontSize: 14,
    textTransform: "uppercase"
  },
  badgeLabelActive: {
    color: colors.text
  },
  badgeDesc: {
    color: colors.softText,
    fontSize: 12
  }
});
