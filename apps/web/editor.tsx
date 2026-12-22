import { ModelPicker } from "./chat.tsx";
import { avatarLimit, statuses } from "../../packages/shared/api.ts";
import type {
  Buddy,
  Character,
  Directory,
} from "../../packages/shared/buddies.ts";
export const fields = [
  ["name", "Name", 64],
  ["pronouns", "Pronouns", 60],
  ["location", "Location", 100],
  ["personalMessage", "Personal message", 160],
  ["interests", "Interests", 500],
  ["biography", "Biography", 1500],
  ["personality", "Personality traits", 1000],
  ["tone", "Tone", 300],
  ["capitalization", "Capitalization", 200],
  ["punctuation", "Punctuation", 200],
  ["slang", "Slang and emoticons", 300],
  ["messageStyle", "Message length, follow-ups and typos", 500],
  ["brief", "Character brief", 12000],
  ["relationship", "How they know you", 2000],
  ["model", "Ollama model", 200],
] as const;
function picture(file: File) {
  return new Promise<string>((resolve, reject) => {
    if (
      file.size > avatarLimit ||
      !["image/png", "image/jpeg"].includes(file.type)
    )
      return reject(Error("Choose a PNG or JPEG up to 2 MiB."));
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(Error("Unable to open the picture."));
    reader.readAsDataURL(file);
  });
}
export function Editor({
  all,
  buddy,
  expired,
}: {
  all: Directory;
  buddy?: Buddy;
  expired: () => void;
}) {
  const c = buddy?.character;
  function input(key: keyof Character) {
    const field = fields.find(([k]) => k === key);
    if (!field) return null;
    const [name, label, maxLength] = field;
    const props = {
      name,
      id: name,
      maxLength,
      defaultValue: c?.[name],
      required: name === "name",
    };
    return (
      <label key={key} htmlFor={name}>
        {label}
        {maxLength >= 500 ? (
          <textarea {...props} rows={name === "brief" ? 5 : 2} />
        ) : (
          <input
            {...props}
            placeholder={
              name === "model" ? "Use installation default" : undefined
            }
          />
        )}
      </label>
    );
  }
  return (
    <>
      <div className="pair">
        {input("name")}
        <label>
          Group
          <select name="groupId" defaultValue={buddy?.groupId ?? ""}>
            <option value="">Ungrouped</option>
            {all.groups.map((g) => (
              <option value={g.id} key={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </label>
        {input("pronouns")}
        <label>
          Status
          <select name="status" defaultValue={c?.status}>
            {statuses.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label>
          Age (or birthday)
          <input
            type="number"
            name="age"
            min={0}
            max={9999}
            defaultValue={c?.age ?? ""}
          />
        </label>
        <label>
          Birthday
          <input type="date" name="birthday" defaultValue={c?.birthday} />
        </label>
      </div>
      {input("location")}
      {input("personalMessage")}
      <label>
        Picture · PNG or JPEG, up to 2 MiB
        <input type="file" name="picture" accept="image/png,image/jpeg" />
      </label>
      {buddy?.hasAvatar && (
        <label className="check">
          <input type="checkbox" name="remove" />
          Remove current picture
        </label>
      )}
      {input("interests")}
      {input("biography")}
      <h3>Personality &amp; writing</h3>
      {input("personality")}
      {input("tone")}
      <div className="pair">
        {input("capitalization")}
        {input("punctuation")}
      </div>
      {input("slang")}
      {input("messageStyle")}
      {input("brief")}
      <div className="pair">
        <label>
          Typing speed (WPM)
          <input
            name="wpm"
            type="number"
            min={1}
            max={1000}
            required
            defaultValue={c?.wpm ?? 45}
          />
        </label>
        <ModelPicker value={c?.model} expired={expired} />
      </div>

      <h3>Relationships</h3>
      {input("relationship")}
      <p>Who else does this buddy know?</p>
      {all.buddies.length <= Number(!!buddy) && (
        <small>Add another buddy to link them here.</small>
      )}
      {all.buddies
        .filter((b) => b.id !== buddy?.id)
        .map((b) => (
          <label className="check" key={b.id}>
            <input
              type="checkbox"
              name="connections"
              value={b.id}
              defaultChecked={buddy?.connections.includes(b.id)}
            />
            {b.character.name}
          </label>
        ))}
      {buddy?.unresolved.length ? (
        <>
          <p>
            Imported names are unlinked. Select local buddies above and uncheck
            the names you have matched.
          </p>
          {buddy.unresolved.map((name, i) => (
            <label
              className="check"
              key={JSON.stringify(buddy.unresolved.slice(0, i + 1))}
            >
              <input
                type="checkbox"
                name="unresolved"
                defaultChecked
                value={name}
              />
              Keep unlinked name “{name}”
            </label>
          ))}
        </>
      ) : null}
    </>
  );
}
export async function editData(form: FormData) {
  const file = form.get("picture");
  const character = {
    ...Object.fromEntries(fields.map(([key]) => [key, form.get(key)])),
    birthday: form.get("birthday"),
    status: form.get("status"),
    age: form.get("age") ? Number(form.get("age")) : null,
    wpm: Number(form.get("wpm")),
  };
  return {
    character,
    groupId: form.get("groupId") || null,
    connections: form.getAll("connections"),
    unresolved: form.getAll("unresolved"),
    avatar:
      file instanceof File && file.name
        ? await picture(file)
        : form.has("remove")
          ? null
          : undefined,
  };
}
