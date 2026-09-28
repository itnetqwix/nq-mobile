import React, { useMemo } from "react";
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import {
  getSocialLinksFromUser,
  hasPublicSocialLinks,
  openSocialLink,
  type SocialMediaLinks,
} from "../../lib/social/socialLinks";
import { socialBrandColors } from "../../theme/brandColors";
import { radii, useThemeColors, useThemedStyles } from "../../theme";
import { Icon, type IconName } from "@/components/ui";

type Props = {
  user?: Record<string, unknown> | null;
  links?: SocialMediaLinks;
  size?: "sm" | "md";
  align?: "left" | "center" | "right";
  style?: StyleProp<ViewStyle>;
};

type LinkItem = {
  id: "facebook" | "instagram" | "website" | "twitter" | "linkedin";
  url: string;
  icon: IconName;
  color: string;
  bg: string;
  label: string;
};

export function PublicSocialLinksRow({
  user,
  links: linksProp,
  size = "md",
  align = "left",
  style,
}: Props) {
  const c = useThemeColors();
  const styles = useStyles();
  const links = linksProp ?? getSocialLinksFromUser(user);

  const items = useMemo<LinkItem[]>(() => {
    const out: LinkItem[] = [];
    if (links.fb?.trim()) {
      out.push({
        id: "facebook",
        url: links.fb.trim(),
        icon: "logo-facebook",
        color: socialBrandColors.facebook.color,
        bg: socialBrandColors.facebook.bg,
        label: "Facebook",
      });
    }
    if (links.instagram?.trim()) {
      out.push({
        id: "instagram",
        url: links.instagram.trim(),
        icon: "logo-instagram",
        color: socialBrandColors.instagram.color,
        bg: socialBrandColors.instagram.bg,
        label: "Instagram",
      });
    }
    if (links.slack?.trim()) {
      out.push({
        id: "website",
        url: links.slack.trim(),
        icon: "globe-outline",
        color: c.brandNavy,
        bg: c.brandSubtle,
        label: "Website",
      });
    }
    if (links.twitter?.trim()) {
      out.push({
        id: "twitter",
        url: links.twitter.trim(),
        icon: "logo-twitter",
        color: "#1DA1F2",
        bg: "#E8F5FD",
        label: "X / Twitter",
      });
    }
    if (links.google?.trim()) {
      out.push({
        id: "linkedin",
        url: links.google.trim(),
        icon: "logo-linkedin",
        color: "#0A66C2",
        bg: "#E8F1FA",
        label: "LinkedIn",
      });
    }
    return out;
  }, [links, c.brandNavy, c.brandSubtle]);

  if (!hasPublicSocialLinks(links) || items.length === 0) return null;

  const dim = size === "sm" ? 34 : 40;
  const iconSize = size === "sm" ? 17 : 20;

  return (
    <View
      style={[
        styles.row,
        align === "center" && styles.rowCenter,
        align === "right" && styles.rowRight,
        size === "sm" && styles.rowSm,
        style,
      ]}
    >
      {items.map((item) => (
        <Pressable
          key={item.id}
          style={({ pressed }) => [
            styles.btn,
            {
              width: dim,
              height: dim,
              borderRadius: dim / 2,
              backgroundColor: item.bg,
            },
            pressed && styles.btnPressed,
          ]}
          onPress={() => void openSocialLink(item.url, item.label)}
          accessibilityRole="link"
          accessibilityLabel={item.label}
        >
          <Icon name={item.icon} size={iconSize} color={item.color} />
        </Pressable>
      ))}
    </View>
  );
}

function useStyles() {
  return useThemedStyles((palette) =>
    StyleSheet.create({
      row: {
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        marginTop: 8,
      },
      rowSm: { marginTop: 6, gap: 6 },
      rowCenter: { justifyContent: "center" },
      rowRight: { justifyContent: "flex-end", alignSelf: "flex-end" },
      btn: {
        alignItems: "center",
        justifyContent: "center",
        borderWidth: 1,
        borderColor: palette.border,
      },
      btnPressed: { opacity: 0.82, transform: [{ scale: 0.96 }] },
    })
  );
}
