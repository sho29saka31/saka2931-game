using System.Globalization;
using System.Text;

namespace S29
{
    /// <summary>ページへ渡す JSON を組み立てる(数値はいつも「.」区切り)。</summary>
    public class JsonOut
    {
        readonly StringBuilder sb = new StringBuilder(512);
        bool first = true;

        public JsonOut(string type)
        {
            sb.Append('{');
            Str("t", type);
        }

        void Key(string k)
        {
            if (!first) sb.Append(',');
            first = false;
            sb.Append('"').Append(k).Append("\":");
        }

        public JsonOut Num(string k, float v, int digits = 3)
        {
            Key(k);
            if (float.IsNaN(v) || float.IsInfinity(v)) v = 0;
            sb.Append(System.Math.Round(v, digits).ToString(CultureInfo.InvariantCulture));
            return this;
        }

        public JsonOut Int(string k, int v)
        {
            Key(k);
            sb.Append(v.ToString(CultureInfo.InvariantCulture));
            return this;
        }

        public JsonOut Bool(string k, bool v)
        {
            Key(k);
            sb.Append(v ? "true" : "false");
            return this;
        }

        public JsonOut Null(string k)
        {
            Key(k);
            sb.Append("null");
            return this;
        }

        public JsonOut NumOrNull(string k, float v, bool hasValue, int digits = 3)
        {
            return hasValue ? Num(k, v, digits) : Null(k);
        }

        public JsonOut Str(string k, string v)
        {
            Key(k);
            if (v == null) { sb.Append("null"); return this; }
            sb.Append('"');
            foreach (var c in v)
            {
                switch (c)
                {
                    case '"': sb.Append("\\\""); break;
                    case '\\': sb.Append("\\\\"); break;
                    case '\n': sb.Append("\\n"); break;
                    case '\r': sb.Append("\\r"); break;
                    case '\t': sb.Append("\\t"); break;
                    default:
                        if (c < 0x20) sb.Append("\\u").Append(((int)c).ToString("x4"));
                        else sb.Append(c);
                        break;
                }
            }
            sb.Append('"');
            return this;
        }

        /// <summary>数の配列。</summary>
        public JsonOut Nums(string k, float[] vs, int count, int digits = 1)
        {
            Key(k);
            sb.Append('[');
            for (int i = 0; i < count; i++)
            {
                if (i > 0) sb.Append(',');
                sb.Append(System.Math.Round(vs[i], digits).ToString(CultureInfo.InvariantCulture));
            }
            sb.Append(']');
            return this;
        }

        public JsonOut Ints(string k, System.Collections.Generic.List<int> vs)
        {
            Key(k);
            sb.Append('[');
            for (int i = 0; i < vs.Count; i++)
            {
                if (i > 0) sb.Append(',');
                sb.Append(vs[i].ToString(CultureInfo.InvariantCulture));
            }
            sb.Append(']');
            return this;
        }

        /// <summary>入れ子のオブジェクト(中身はそのまま書く)。</summary>
        public JsonOut Raw(string k, string json)
        {
            Key(k);
            sb.Append(json);
            return this;
        }

        public override string ToString()
        {
            return sb.ToString() + "}";
        }

        public void Send()
        {
            Bridge.Emit(ToString());
        }
    }
}
