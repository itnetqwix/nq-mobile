import { createNativeStackNavigator } from "@react-navigation/native-stack";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  Text,
  View,
} from "react-native";
import { useAuth } from "../features/auth/context/AuthContext";
import { CertificatesSetupScreen } from "../features/trainer-profile/screens/CertificatesSetupScreen";
import { DegreesSetupScreen } from "../features/trainer-profile/screens/DegreesSetupScreen";
import { WorkExperienceSetupScreen } from "../features/trainer-profile/screens/WorkExperienceSetupScreen";
import {
  getTrainerExtra,
  saveTrainerCredentials,
} from "../features/trainer-profile/lib/trainerProfileSetup";
import type {
  TrainerCertificate,
  TrainerDegree,
  TrainerWorkExperience,
} from "../features/trainer-profile/types/trainerCredentials";
import { nestedStackScreenOptions } from "./stackTransitions";
import { space, typography, useThemeColors } from "../theme";

export type TrainerProfileSetupStackParamList = {
  CredentialsHub: undefined;
  Certificates: undefined;
  WorkExperience: undefined;
  Degrees: undefined;
};

const Stack = createNativeStackNavigator<TrainerProfileSetupStackParamList>();

type Props = { onComplete: () => void };

type HubProps = {
  certificates: TrainerCertificate[];
  workExperience: TrainerWorkExperience[];
  degrees: TrainerDegree[];
  onOpen: (screen: "Certificates" | "WorkExperience" | "Degrees") => void;
  onSkipAll: () => void;
  onFinish: () => void;
};

function CredentialsHub({
  certificates,
  workExperience,
  degrees,
  onOpen,
  onSkipAll,
  onFinish,
}: HubProps) {
  const c = useThemeColors();
  const rows = [
    {
      key: "Certificates" as const,
      title: "Certificates",
      hint: "Add licenses and certifications",
      count: certificates.length,
    },
    {
      key: "WorkExperience" as const,
      title: "Work experience",
      hint: "Roles and coaching history",
      count: workExperience.length,
    },
    {
      key: "Degrees" as const,
      title: "Education",
      hint: "Degrees and institutions",
      count: degrees.length,
    },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: c.background, padding: space.lg, gap: space.md }}>
      <Text style={[typography.titleLg, { color: c.text }]}>Complete your expert profile</Text>
      <Text style={[typography.body, { color: c.textSecondary }]}>
        Open any section below — fill what you have now and finish when you are ready.
      </Text>
      {rows.map((row) => (
        <Pressable
          key={row.key}
          onPress={() => onOpen(row.key)}
          style={{
            borderWidth: 1,
            borderColor: c.border,
            backgroundColor: c.surface,
            borderRadius: 12,
            padding: space.md,
            gap: 4,
          }}
          accessibilityRole="button"
          accessibilityLabel={row.title}
        >
          <Text style={[typography.titleSm, { color: c.text }]}>{row.title}</Text>
          <Text style={[typography.caption, { color: c.textSecondary }]}>{row.hint}</Text>
          <Text style={[typography.caption, { color: c.primary, fontWeight: "600" }]}>
            {row.count > 0 ? `${row.count} saved · Open` : "Not started · Open"}
          </Text>
        </Pressable>
      ))}
      <Pressable
        onPress={onFinish}
        style={{
          marginTop: space.md,
          backgroundColor: c.primary,
          borderRadius: 12,
          paddingVertical: 14,
          alignItems: "center",
        }}
      >
        <Text style={[typography.body, { color: "#fff", fontWeight: "700" }]}>
          Save and continue
        </Text>
      </Pressable>
      <Pressable onPress={onSkipAll} style={{ paddingVertical: 12, alignItems: "center" }}>
        <Text style={[typography.body, { color: c.textSecondary }]}>Skip for now</Text>
      </Pressable>
    </View>
  );
}

export function TrainerProfileSetupNavigator({ onComplete }: Props) {
  const { user, refreshUser } = useAuth();
  const extra = getTrainerExtra(user);
  const [certificates, setCertificates] = useState<TrainerCertificate[]>(
    extra.certificates ?? []
  );
  const [workExperience, setWorkExperience] = useState<TrainerWorkExperience[]>(
    extra.work_experience ?? []
  );
  const [degrees, setDegrees] = useState<TrainerDegree[]>(extra.degrees ?? []);
  const [saving, setSaving] = useState(false);

  const persist = async (
    patch: {
      certificates?: TrainerCertificate[];
      work_experience?: TrainerWorkExperience[];
      degrees?: TrainerDegree[];
    },
    options?: { completed?: boolean; skipped?: boolean }
  ) => {
    setSaving(true);
    try {
      await saveTrainerCredentials(user, patch, options);
      await refreshUser();
      onComplete();
    } finally {
      setSaving(false);
    }
  };

  if (saving) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  return (
    <Stack.Navigator screenOptions={nestedStackScreenOptions({ animation: "fade" })}>
      <Stack.Screen name="CredentialsHub" options={{ title: "Expert profile" }}>
        {({ navigation }) => (
          <CredentialsHub
            certificates={certificates}
            workExperience={workExperience}
            degrees={degrees}
            onOpen={(screen) => navigation.navigate(screen)}
            onSkipAll={() =>
              void persist(
                { certificates, work_experience: workExperience, degrees },
                { skipped: true }
              )
            }
            onFinish={() =>
              void persist(
                { certificates, work_experience: workExperience, degrees },
                { completed: true }
              )
            }
          />
        )}
      </Stack.Screen>
      <Stack.Screen name="Certificates" options={{ title: "Certificates" }}>
        {({ navigation }) => (
          <CertificatesSetupScreen
            initial={certificates}
            onSkip={() => navigation.goBack()}
            onNext={(items) => {
              setCertificates(items);
              navigation.goBack();
            }}
          />
        )}
      </Stack.Screen>
      <Stack.Screen name="WorkExperience" options={{ title: "Work experience" }}>
        {({ navigation }) => (
          <WorkExperienceSetupScreen
            initial={workExperience}
            onSkip={() => navigation.goBack()}
            onNext={(items) => {
              setWorkExperience(items);
              navigation.goBack();
            }}
          />
        )}
      </Stack.Screen>
      <Stack.Screen name="Degrees" options={{ title: "Education" }}>
        {({ navigation }) => (
          <DegreesSetupScreen
            initial={degrees}
            onSkip={() => navigation.goBack()}
            onFinish={(items) => {
              setDegrees(items);
              navigation.goBack();
            }}
          />
        )}
      </Stack.Screen>
    </Stack.Navigator>
  );
}
