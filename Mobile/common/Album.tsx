import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  Modal,
  Pressable,
  SafeAreaView,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { Button, css, green, Picture, type Screen } from "./kit";
import { fa, type Stay } from "../../Shared/stays";
import { photoUri } from "./photo";

type Source = { screen: Screen; stay: Stay };
function Photo({
  source,
  index,
  height,
  big = false,
}: {
  source: Source;
  index: number;
  height: number;
  big?: boolean;
}) {
  const { screen, stay } = source;
  const [uri, set] = useState<string>(),
    [error, fail] = useState(false),
    [attempt, retry] = useState(0);
  const request = useRef(screen.request);
  const id = stay.id,
    count = stay.details?.photoCount || 0;
  useEffect(() => {
    if (!count) return;
    let active = true;
    set(undefined);
    fail(false);
    request
      .current<{ pixels: string }>("listing-photo?stayId=" + encodeURIComponent(id) + "&index=" + index)
      .then((v) => {
        if (active) set(photoUri(v.pixels, index === count));
      })
      .catch(() => {
        if (active) fail(true);
      });
    return () => {
      active = false;
    };
  }, [id, count, index, attempt, stay.version]);
  if (!count && screen.demo)
    return (
      <View>
        <Picture i={stay.picture} height={height} />
        <Text
          style={{
            position: "absolute",
            bottom: 5,
            right: 6,
            backgroundColor: "#102d2ecc",
            color: "white",
            paddingHorizontal: 6,
            borderRadius: 6,
            fontSize: 11,
          }}
        >
          نمونه
        </Text>
      </View>
    );
  return (
    <View
      style={{
        height,
        justifyContent: "center",
        alignItems: "center",
        backgroundColor: big ? "#24272d" : "#e4f0ed",
        borderRadius: big ? 0 : 12,
        overflow: "hidden",
      }}
    >
      {!count ? (
        <Text style={css.text}>بدون عکس</Text>
      ) : error ? (
        <Button light title="تلاش دوباره" onPress={() => retry(attempt + 1)} />
      ) : uri ? (
        <Image
          accessibilityLabel={stay.details?.captions?.[index] || stay.title}
          source={{ uri }}
          style={{ width: "100%", height }}
          resizeMode={big ? "contain" : "cover"}
          onError={() => fail(true)}
        />
      ) : (
        <ActivityIndicator color={green} />
      )}
    </View>
  );
}
export function Cover({ screen, stay, height = 140 }: Source & { height?: number }) {
  return <Photo source={{ screen, stay }} index={0} height={height} />;
}
export default function Album(source: Source) {
  const { width, height } = useWindowDimensions(),
    { stay } = source;
  const [open, show] = useState(false),
    [index, pick] = useState(0);
  const count = stay.details?.photoCount || 0,
    total = count + Number(!!stay.details?.panorama);
  const list = useRef<FlatList<number>>(null);
  useEffect(() => {
    if (!open) return;
    list.current?.scrollToOffset({ offset: index * width, animated: false });
  }, [width, open, index]);
  if (!total) return <Cover {...source} height={210} />;
  const caption = index === count ? "پانوراما" : stay.details?.captions?.[index];
  function controls() {
    return (
      <View style={css.row}>
        <Button title="قبلی" light onPress={() => pick((index + total - 1) % total)} />
        <Text style={{ color: open ? "white" : green }}>
          {fa(index + 1)} از {fa(total)}
        </Text>
        <Button title="بعدی" light onPress={() => pick((index + 1) % total)} />
      </View>
    );
  }
  return (
    <View style={css.stack}>
      <Pressable
        onPress={() => show(true)}
        accessibilityLabel="نمایش تمام صفحه تصاویر"
        accessibilityRole="button"
      >
        <Photo key={index} source={source} index={index} height={210} />
        <Text
          style={{
            position: "absolute",
            bottom: 10,
            left: 10,
            color: "white",
            backgroundColor: "#0009",
            padding: 6,
            borderRadius: 6,
          }}
        >
          مشاهده تصاویر · {fa(total)}
        </Text>
      </Pressable>
      {total > 1 && controls()}
      {!!caption && <Text style={css.text}>{caption}</Text>}
      <Modal
        visible={open}
        onRequestClose={() => show(false)}
        supportedOrientations={["portrait", "landscape"]}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: "#24272d" }}>
          <View style={[css.row, { paddingHorizontal: 10 }]}>
            <Button light title="بستن" onPress={() => show(false)} />
            <Text numberOfLines={1} style={{ color: "white", flex: 1, textAlign: "right" }}>
              {stay.title}
            </Text>
          </View>
          <FlatList
            ref={list}
            data={Array.from({ length: total }, (_, i) => i)}
            horizontal
            pagingEnabled
            initialScrollIndex={index}
            initialNumToRender={1}
            windowSize={3}
            getItemLayout={(_, i) => ({ length: width, offset: i * width, index: i })}
            keyExtractor={String}
            onMomentumScrollEnd={(e) =>
              pick(Math.min(total - 1, Math.max(0, Math.round(e.nativeEvent.contentOffset.x / width))))
            }
            renderItem={({ item }) => (
              <View style={{ width, justifyContent: "center" }}>
                <Photo source={source} index={item} height={Math.max(100, height - 250)} big />
              </View>
            )}
          />
          <Text numberOfLines={1} style={{ color: "white", textAlign: "center" }}>
            {caption}
          </Text>
          <View style={{ padding: 10 }}>{controls()}</View>
          <ScrollView horizontal style={{ flexGrow: 0, maxHeight: 65 }}>
            {Array.from({ length: total }, (_, i) => (
              <Pressable
                key={i}
                style={{
                  width: 85,
                  borderWidth: 2,
                  borderColor: i === index ? "white" : "transparent",
                  opacity: i === index ? 1 : 0.55,
                }}
                onPress={() => pick(i)}
              >
                <Photo source={source} index={i} height={54} />
              </Pressable>
            ))}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </View>
  );
}
