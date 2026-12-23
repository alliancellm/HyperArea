using System;
using System.Collections.Generic;
using System.IO;
using Concentus; // IOpusDecoder için bu using gerekli
using Concentus.Structs;
using NAudio.Wave;

namespace HyperArea.Core
{
    public class OpusWaveStream : WaveStream
    {
        private readonly Stream _sourceStream;
        private readonly IOpusDecoder _decoder; // DEĞİŞİKLİK 1: Tipi IOpusDecoder yapıldı.
        private readonly List<byte[]> _opusPackets;
        private readonly WaveFormat _waveFormat;
        private int _packetIndex;
        private byte[] _decodedPcmBuffer;
        private int _decodedPcmBufferPosition;

        public override WaveFormat WaveFormat => _waveFormat;
        public override long Length { get; }
        public override long Position { get; set; }

        public OpusWaveStream(Stream sourceStream)
        {
            _sourceStream = sourceStream;
            _waveFormat = new WaveFormat(48000, 16, 2);
            _decoder = OpusCodecFactory.CreateDecoder(_waveFormat.SampleRate, _waveFormat.Channels);
            _opusPackets = ParseOggStream();

            long totalSamples = 0;
            foreach (var packet in _opusPackets)
            {
                //totalSamples += OpusPacketInfo.GetNumSamples(packet, 0, packet.Length, _waveFormat.SampleRate);
            }
            Length = totalSamples * _waveFormat.Channels * 2;
        }

        private List<byte[]> ParseOggStream()
        {
            var packets = new List<byte[]>();
            var reader = new BinaryReader(_sourceStream);
            var pageSegments = new List<int>();
            var currentPacket = new List<byte>();

            while (_sourceStream.Position < _sourceStream.Length)
            {
                if (FindNextOggPage(reader) == false) break;

                _sourceStream.Position += 22;
                int segmentCount = reader.ReadByte();
                pageSegments.Clear();
                for (int i = 0; i < segmentCount; i++)
                {
                    pageSegments.Add(reader.ReadByte());
                }

                for (int i = 0; i < segmentCount; i++)
                {
                    int segmentLength = pageSegments[i];
                    byte[] segmentData = reader.ReadBytes(segmentLength);
                    currentPacket.AddRange(segmentData);

                    if (segmentLength < 255)
                    {
                        if (currentPacket.Count > 8 && currentPacket[0] == 'O' && currentPacket[1] == 'p')
                        {
                            // Başlık paketini atla
                        }
                        else
                        {
                            packets.Add(currentPacket.ToArray());
                        }
                        currentPacket.Clear();
                    }
                }
            }
            return packets;
        }

        private bool FindNextOggPage(BinaryReader reader)
        {
            const uint oggS = 0x5367674F; // "OggS"
            while (reader.BaseStream.Position <= reader.BaseStream.Length - 4)
            {
                if (reader.ReadUInt32() == oggS)
                {
                    reader.BaseStream.Position -= 4;
                    return true;
                }
                reader.BaseStream.Position -= 3;
            }
            return false;
        }

        public override int Read(byte[] buffer, int offset, int count)
        {
            int bytesRead = 0;
            while (bytesRead < count)
            {
                if (_decodedPcmBuffer != null && _decodedPcmBufferPosition < _decodedPcmBuffer.Length)
                {
                    int bytesToCopy = Math.Min(count - bytesRead, _decodedPcmBuffer.Length - _decodedPcmBufferPosition);
                    Array.Copy(_decodedPcmBuffer, _decodedPcmBufferPosition, buffer, offset + bytesRead, bytesToCopy);
                    _decodedPcmBufferPosition += bytesToCopy;
                    bytesRead += bytesToCopy;
                }
                else
                {
                    if (_packetIndex >= _opusPackets.Count)
                    {
                        break;
                    }

                    byte[] nextPacket = _opusPackets[_packetIndex++];

                    // DEĞİŞİKLİK 2: Decode metodu basitleştirildi ve düzeltildi.
                    short[] pcmShorts = new short[1920 * 2]; // En büyük olası paket boyutu için buffer
                  //  int samplesDecoded = _decoder.Decode(nextPacket, 0, nextPacket.Length, pcmShorts, 0);

                   // if (samplesDecoded > 0)
                  //  {
                        //int bytesDecoded = samplesDecoded * _waveFormat.Channels * 2;
                       // _decodedPcmBuffer = new byte[bytesDecoded];
                       // Buffer.BlockCopy(pcmShorts, 0, _decodedPcmBuffer, 0, bytesDecoded);
                       // _decodedPcmBufferPosition = 0;
                   // }
                }
            }
            Position += bytesRead;
            return bytesRead;
        }

        protected override void Dispose(bool disposing)
        {
            _sourceStream?.Dispose();
            base.Dispose(disposing);
        }
    }
}