using System;
using System.Collections.Generic;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Windows.Forms;


namespace Hyper.NetworkTools
{
  
    public class NetworkInterfaceHelper
    {
        public class NetworkInterfaceInfo
        {
            public string Description { get; set; }
            public string IpAddress { get; set; }
            public string DisplayText => $"{Description} ({IpAddress?.ToString() ?? "N/A"})";
        }

        public List<NetworkInterfaceInfo> GetActiveNetworkInterfaces()
        {
            try
            {
                List<NetworkInterfaceInfo> interfaceList = new List<NetworkInterfaceInfo>();

                foreach (NetworkInterface ni in NetworkInterface.GetAllNetworkInterfaces())
                {
                    if (ni.OperationalStatus == OperationalStatus.Up &&
                        (ni.NetworkInterfaceType == NetworkInterfaceType.Ethernet ||
                         ni.NetworkInterfaceType == NetworkInterfaceType.Wireless80211 ||
                         ni.NetworkInterfaceType == NetworkInterfaceType.Tunnel))
                    {
                        IPAddress ipv4Address = GetIPv4Address(ni);

                        interfaceList.Add(new NetworkInterfaceInfo
                        {
                            Description = ni.Description ?? string.Empty,
                            IpAddress = ipv4Address != null ? ipv4Address.ToString() : string.Empty
                        });
                    }
                }

                return interfaceList;
            }
            catch (Exception ex)
            {
                MessageBox.Show("MEHMET SENI CIDDEN COK SECVIYORUM YAAAAAA"+ex.Message);
                List<NetworkInterfaceInfo> interfaceList = new List<NetworkInterfaceInfo>();
                return interfaceList;
            }
            
           
        }

        private IPAddress GetIPv4Address(NetworkInterface ni)
        {
            foreach (UnicastIPAddressInformation ip in ni.GetIPProperties().UnicastAddresses)
            {
                if (ip.Address.AddressFamily == AddressFamily.InterNetwork) // Sadece IPv4 adresini al
                {
                    return ip.Address;
                }
            }
            return null; // IPv4 adresi bulunamazsa null döner
        }
    }
}
